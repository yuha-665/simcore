// SimCore 엔진 — 턴 처리의 심장. 전부 순수 함수 (호스트 의존성 없음).
//
// 상태(state) 구조:
// {
//   vars: { id: value, ... },                // 스키마 vars의 현재 값
//   meta: {
//     turn: 0,                               // 엔진 내부 턴 카운터 (output 처리 횟수)
//     armed: { actionId: true },             // 무장된 액션
//     actionLastUsed: { actionId: turn },    // 액션 쿨다운 기준점
//     eventLastFired: { eventId: turn },     // 이벤트 쿨다운 기준점
//     firedOnce: { eventId: true },          // once 이벤트 기록
//     pendingNotifies: [ '...' ],            // 다음 전송에 실릴 이벤트 통지
//   }
// }

const { evaluate, truthy, itemExpiry, itemValue, referencedVars, JOSA_RE } = require('./expr');
const { mainInjectionText, auxImageSpec, fillInstruction } = require('./assets');
const { SCN_IDX, SCN_TURNS, scenarioConfig, currentActIndex, scenarioExposedVal, scenarioTransition,
  scenarioInjectionText } = require('./scenario');
const { timeConfig, exposedValues, parseStart, epochFrom, calendarOf, formatDate, formatClock, clockExposed, parseClockText,
  MIN_PER_DAY, SKIP_DAY, SKIP_MIN, EPOCH_KEY, TURN_MIN_KEY, rollStart, startOf, markStart } = require('./time');
const boardMod = require('./board'); // 커뮤니티 보드 (v0.95) — 옵트인
const shopMod = require('./shop');   // 상점 (v0.96) — 옵트인
const msgrMod = require('./messenger'); // 메신저 (v1.2.0) — 옵트인
const streamMod = require('./stream'); // 라이브 방송 (v1.42.0) — 옵트인
const achMod = require('./achieve');   // 업적 (v1.63.0)
const paperMod = require('./papers');  // 결과 종이 (v1.64.0)
const bondMod = require('./bond');     // 관계 단계 (v1.67.0)
const gazMod = require('./gazette');   // 주간 신문 (v1.74.0)
const questMod = require('./quest');    // 의뢰판 (v1.7.9) — 옵트인
const vnMod = require('./vn');          // VN 무대 — 장소 이동 인용과 한 응답 안의 동선
const mapMod = require('./map');        // 지도 (v1.23.0) — 들른 곳 기록, 옵트인
const choiceMod = require('./choice');  // 보조가 쓰는 갈림길 (v1.8.0) — 옵트인
const fightMod = require('./fight');    // 전투 안무 (v1.6.0) — checks[].fight, 옵트인
const secretMod = require('./secret');  // 비밀 (v1.10.0) — 모르는 건 말할 수 없다, 옵트인
const cpMod = require('./checkpoint');  // 체크포인트 (v1.11.0) — 되감기, 옵트인 (효과가 쓰면 켜진다)
const frontMod = require('./front');    // 무대 뒤 (v1.12.0) — 유저가 안 봐도 흐르는 진영 시계, 옵트인
const gaugeMod = require('./gauge');    // 사건 게이지 (v1.14.0) — 랜덤 사건이 작중 시간으로 차는 숨은 게이지로 온다, 옵트인
const sampleMod = require('./sample');  // 추첨 (v1.18.0) — 후보 풀에서 N개를 중복 없이 목록 변수에, 옵트인
const sheetMod = require('./sheet');    // 동적 시트 (v1.27.0) — 마크한 시트의 채팅별 '지금 달라진 점' 칸, 옵트인
const calendarMod = require('./calendar'); // 달력 — 한 해의 날(day_id · lead_id …, v1.65.0), 옵트인
const scheduleMod = require('./schedule'); // 주간 일정 (v1.28.0) — 요일 칸·today_job·⏩ 빨리 가기, 옵트인

const DEFAULT_TEXT_MAXLEN = 200;
const DEFAULT_SYSTEM_GUIDE =
  '수치·상태는 시스템이 관리한다. 본문에 상태창이나 수치 표를 직접 쓰지 말고 서사에만 집중하라.';

/**
 * 이벤트가 발동한 턴에만 덧붙는 충돌 해소 규칙.
 * 이벤트는 엔진이 이미 확정하고 수치까지 반영한 사실이라, 서사가 이를 무시하면
 * 숫자와 이야기가 어긋난다. 그렇다고 "유저 입력보다 무조건 우선"이라고 하면
 * 모델이 유저 행동을 통째로 버려 조작감이 사라진다. 그래서
 * "사건은 확정, 유저 행동은 시도" 로 층을 나눠 둘 다 살린다.
 */
const DEFAULT_EVENT_PRIORITY =
  '※ 위 [이벤트]는 시스템이 이미 확정해 수치까지 반영한 사실이다. 일어나지 않은 것처럼 쓰거나 미루지 말고 이번 서사에 반드시 드러내라. '
  + '유저의 행동과 양립하지 않으면, 유저의 행동은 그대로 "시도"하게 두되 그 결과를 이 사건이 바꾸도록 전개하라 '
  + '(유저의 행동 자체를 없던 일로 만들지는 마라).';

// 판정([판정] 줄)이 실제로 있는 턴에만 덧붙는다 — eventPriority와 같은 절약 원칙.
// 이 한 줄이 없으면 모델이 "17이 나왔지만 아슬아슬하게 실패했다"처럼 결과를 뒤집어 쓴다.
const DEFAULT_CHECK_GUIDE =
  '※ 위 [판정]은 시스템이 주사위로 확정한 결과다. 성공을 실패로, 실패를 성공으로 뒤집어 서술하지 마라. '
  + '수치를 본문에 나열하지 말고 그 결과의 무게를 장면으로 그려라.';

/**
 * 막간 — 주인공이 등장하지 않는 장면 (v1.5.0, actions[].offstage).
 * 계기(유저): "페르소나가 존재하면 억지로 계속 등장시켜서" 주변 인물끼리 굴러가는 장면이나
 * 흑막의 뒷이야기를 볼 수가 없다. 프롬프트 토글에서 페르소나 칸을 빼거나 작가노트에 매번
 * 적으면 되지만 그걸 턴마다 하는 게 불편하다 → 버튼 하나로.
 *
 * 셋째 줄이 이 지시문의 핵심이다. 주인공을 지우면 모델은 유저 입력을 여전히 "주인공의 말"로
 * 읽으려 하므로(그래서 없앤 주인공이 되돌아온다), 입력의 신분을 아예 연출 지시로 바꿔 준다.
 */
const DEFAULT_OFFSTAGE =
  '[막간 — 주인공 부재] 이번 장면에 주인공(유저 페르소나)은 등장하지 않는다.\n'
  + '- 주인공의 대사·행동·생각·시점을 쓰지 마라. 다른 인물이 주인공을 부르거나 찾아오게 만들지도 마라. '
  + '주인공을 향한 2인칭 서술("당신은 …")도 쓰지 마라.\n'
  + '- 다른 인물들이 각자의 자리에서 알아서 움직이는 장면을 써라 — 조연들끼리의 대화, 다른 곳에서 벌어지는 사건, '
  + '배후 인물의 모의처럼 주인공이 모르는 곳의 이야기가 이 장면의 몫이다.\n'
  + '- 유저의 입력은 주인공의 말이나 행동이 아니라 "무엇을 비출지" 정하는 연출 지시다. 대사로 옮기지 말고 장면으로 만들어라.';

/**
 * 하루 넘김 대리 정산 (v1.7.0, actions[].dayClose).
 *
 * 계기(유저·에고서치 제보): "하루넘기기 안 누르고 그냥 채팅으로 '하루가 지났다' 하면 인식을 못 한다."
 * 원인은 버그가 아니라 **입구가 봇마다 다른 것**이었다 — 보조에게 skip_day를 준 봇(romance)은
 * 채팅으로 넘어가고, 버튼만 둔 봇(daily·zombie)은 날짜 권한 자체가 없어 영영 안 넘어갔다
 * (v0.51 주석: "AI에게 열어 두면 서사가 '며칠 뒤'라고 흘리는 순간 날짜가 튄다"). 그 우려는
 * 이제 낡았다 — desc 규칙·원장·유령 밤 빗장이 다 생겼고, 무엇보다 **달력은 서사를 따라간다**(v1.5.5).
 *
 * 그래서 날짜 권한을 여는 대신 **버튼을 대신 눌러 준다**: 정산은 여전히 그 액션의 effects 한 벌뿐이라
 * 두 입구가 갈라질 수 없다 (idol이 손으로 만든 night_req 기제를 엔진으로 올린 것).
 * 보조는 "하루가 넘어갔다"만 신고하고, 무엇이 정산되는지는 스키마가 정한다 — 기록자지 심판이 아니다.
 */
const DEFAULT_DAYCLOSE_NOTIFY =
  '서사가 하루를 넘겼으므로 시스템이 하루 정산을 대신 마쳤다 (날짜·상태는 갱신됨). '
  + '이미 지나간 그 하루를 다시 넘기지 말고, 새 날의 장면을 이어서 써라.';

/** 끼어들기 (v1.68.0) — 걸어 둔 액션 대신 올 일. 위에서부터 조건이 맞는 첫 줄, 없으면 null. 단추로 건 것에만: ⏩ · 서사가 넘긴 하루의 정산에는 안 낀다 */
function detourOf(schema, state, action) {
  if (!Array.isArray(action?.detours) || !action.detours.length || (action.mode || 'oneshot') !== 'oneshot') return null;
  const look = makeLookup(schema, state.vars);
  return action.detours.find((d) => { try { return !!d && typeof d.when === 'string' && truthy(evaluate(d.when, look, null)); } catch { return false; } }) || null;
}

function dayCloseAction(schema) {
  return (schema?.actions || []).find((a) => a && a.dayClose === true) || null;
}

// 갈림길이 걸려 있는 동안 매 전송 덧붙는다 — 지시문은 AI가 모르는 것만 말한다는 원칙대로,
// 선택지 내용은 안 싣는다(그건 유저 상태창의 것이다). 모델이 대신 골라 버리는 것만 막는다.
const VN_TAG_REMINDER = '[그림] 위 [Image tags]의 인물이 말할 때마다 그 대사 바로 윗줄에 그 인물의 그림 태그를 한 줄씩 넣어라. 여럿이 말하는 장면이어도, 앞 응답에 태그가 없었어도 빠뜨리지 마라.';
const DEFAULT_CHOICE_WAIT =
  '[선택 대기] 유저에게 선택지가 제시되어 있고 아직 고르지 않았다. 대신 선택하거나 재촉하지 말고, '
  + '어느 쪽으로도 결과를 확정하지 않는 서술을 하라.';

// 강제 갈림길 (v1.8.0 strict) — 유저가 선택지 밖의 글을 보낸 턴. 유저 글은 어댑터가 대체문으로 바꿔 모델은
// 원문을 못 보지만, "왜 이 선택인가"는 여기서 말한다. promptState.forcedChoiceGuide로 교체·끄기.
const DEFAULT_CHOICE_FORCED =
  '[선택 강제] 유저는 선택지 밖의 행동을 적었고, 그것은 이 세계에서 허락되지 않는다 — 없었던 일이다. '
  + '시스템이 정한 위 [선택] 항목만이 실제로 벌어진다. 유저가 그것을 스스로 고른 것처럼 쓰지 말고, '
  + '고르지 못해 그 길로 떠밀리는 장면을 써라.';

// ── 초기화 ──────────────────────────────────────────────────

function initState(schema, opts = {}) {
  const vars = {};
  for (const v of schema.vars) {
    vars[v.id] = v.init !== undefined ? v.init : defaultInit(v);
  }
  // 시간 체계(schema.time) — 내부 저장은 epoch(분) 정수 하나. 스키마 vars가 아니라
  // 엔진 예약 키라 allow에 올릴 수 없고, 보조 AI가 날짜를 직접 만질 방법이 없다.
  //
  // 시작 시각 무작위(v0.80)는 **rng를 준 호출자에게만** 걸린다. 세션은 chatId로 시드를
  // 만들어 넘기므로 판마다 다르고 같은 판 안에서는 고정이다. 진단·테스트처럼 rng를 안 주는
  // 호출자는 예전 그대로 start에서 시작한다 — 결정적 경로를 흔들지 않는다.
  const tcfg = timeConfig(schema);
  if (tcfg) {
    vars[EPOCH_KEY] = tcfg.startRandom && typeof opts.rng === 'function'
      ? epochFrom(rollStart(tcfg, opts.rng), tcfg.calendar)
      : tcfg.startEpoch;
    markStart(tcfg, vars);
  }
  // 시나리오(v0.90)도 같은 계열의 예약 키 — 1막·0턴에서 시작한다
  if (scenarioConfig(schema)) { vars[SCN_IDX] = 0; vars[SCN_TURNS] = 0; }
  // 비밀(v1.10.0)도 같은 계열 — sec_<id> = -1 (아직 하나도 안 열림)
  secretMod.ensureSecretKeys(schema, vars);
  // 무대 뒤(v1.12.0)도 같은 계열 — fr_<id> = 시작값, frs_<id> = -1
  frontMod.ensureFrontKeys(schema, vars);
  // 사건 게이지(v1.14.0)도 같은 계열 — re_gauge·re_cool = 0
  gaugeMod.ensureGaugeKeys(schema, vars);
  const st = {
    vars,
    meta: { turn: 0, setupDone: false, armed: {}, actionLastUsed: {}, eventLastFired: {}, firedOnce: {}, pendingNotifies: [] },
  };
  // 커뮤니티 보드 (v0.95) — 첫 상태부터 빈 보드 (reconcile 없이 읽는 호출자 대비)
  if (boardMod.boardConfig(schema)) st.board = boardMod.initBoard();
  shopMod.ensureShops(schema, st); // 상점 (v0.96, v1.4.0 다중 — 단수 state.shop / 배열 state.shops[id])
  questMod.ensureQuestBoard(schema, st); // 의뢰판 (v1.7.9)
  if (msgrMod.msgrConfig(schema)) { st.msgr = msgrMod.initMsgr(); msgrMod.syncRooms(schema, st); } // 메신저 (v1.2.0) · 정해 둔 방 (v1.41.0)
  streamMod.ensureStream(schema, st); // 라이브 방송 (v1.42.0) — 켠 봇만
  gazMod.ensureGazette(schema, st);   // 주간 신문 (v1.74.0) — 켠 봇만
  sheetMod.ensureSheets(schema, st); // 동적 시트 (v1.27.0) — 첫 상태부터 빈 칸
  return st;
}

/** AI 최초설정이 아직 필요한 상태인가 */
function isSetupPending(schema, state) {
  return !!schema.setup?.ai?.enabled && !state.meta.setupDone && state.meta.turn === 0;
}

/** 프리셋 적용 (새 시작 전용 — 진행 중 채팅에 쓰면 수치가 덮어써짐) */
function applyPreset(schema, prevState, presetId) {
  const preset = (schema.setup?.presets || []).find((p) => p.id === presetId);
  if (!preset) return { state: prevState, applied: false };
  const state = reconcileState(schema, clone(prevState));
  const varById = Object.fromEntries(schema.vars.map((v) => [v.id, v]));
  // 시작 시점(startAt) — 시간 체계가 켜져 있으면 **시계도 시작값의 일부**다.
  // epoch은 스키마 vars가 아니라 엔진 예약 키라 set으로는 못 건드리는데, "주말 오후에 시작"
  // 같은 배경 프리셋은 그게 정확히 필요한 것이라 여기만 따로 연다 (실측: daily 템플릿의 주말 판).
  const tcfg = timeConfig(schema);
  if (tcfg && preset.startAt) {
    const parts = parseStart(preset.startAt, tcfg.calendar);
    if (parts) { state.vars[EPOCH_KEY] = epochFrom(parts, tcfg.calendar); markStart(tcfg, state.vars); }
  }
  for (const [id, val] of Object.entries(preset.set || {})) {
    const def = varById[id];
    if (!def) continue;
    const to = coerce(def, val);
    if (to !== undefined) state.vars[id] = to;
  }
  return { state, applied: true };
}

const DEFAULT_LIST_MAX_ITEMS = 20;
const DEFAULT_LIST_ITEM_MAXLEN = 40;

function defaultInit(v) {
  switch (v.type) {
    case 'int': case 'float': return v.min ?? 0;
    case 'text': return '';
    case 'bool': return false;
    case 'enum': return v.enum[0];
    case 'list': return [];
  }
}

function clone(state) {
  return JSON.parse(JSON.stringify(state));
}

/**
 * 스키마 업데이트 호환: 구버전 세이브에 없는 변수는 init으로 채우고,
 * 스키마에서 사라진 변수는 보존하되 무시한다 (파괴적 삭제 금지).
 * 모든 페이즈 진입 시 clone 직후 호출된다.
 */
function reconcileState(schema, state) {
  state.vars = state.vars || {};
  for (const v of schema.vars) {
    if (!(v.id in state.vars)) state.vars[v.id] = v.init !== undefined ? v.init : defaultInit(v);
  }
  // 타입·범위 정리 (v1.14.7) — 전엔 없는 키만 채웠다. 편집기에서 타입을 바꾸거나(text→int) 다른 스키마의 세이브를 가져오면
  // 옛 값("평범", [...])이 그대로 남아 evaluate가 던져 정산 전체가 매 턴 죽었다(점검 영역 3 #9). 맞지 않는 값은 coerce로
  // 고치고, 못 고치면(선택지 밖) 시작값. 범위 밖 숫자는 클램프. 맞는 값은 손대지 않는다.
  for (const v of schema.vars) {
    const cur = state.vars[v.id];
    const num = v.type === 'int' || v.type === 'float';
    const okType = num ? (typeof cur === 'number' && Number.isFinite(cur))
      : v.type === 'bool' ? typeof cur === 'boolean'
      : v.type === 'list' ? Array.isArray(cur)
      : v.type === 'enum' ? (typeof cur === 'string' && Array.isArray(v.enum) && v.enum.includes(cur))
      : typeof cur === 'string';
    if (okType && (!num || ((v.min == null || cur >= v.min) && (v.max == null || cur <= v.max)))) continue;
    const fixed = coerce(v, cur);
    state.vars[v.id] = fixed === undefined ? (v.init !== undefined ? v.init : defaultInit(v)) : fixed;
  }
  // 시간 체계를 나중에 켠 진행 중 세이브 — 시작 시점부터 흐른 것으로 친다
  const tcfg = timeConfig(schema);
  if (tcfg && typeof state.vars[EPOCH_KEY] !== 'number') state.vars[EPOCH_KEY] = tcfg.startEpoch;
  if (tcfg && typeof state.vars[TURN_MIN_KEY] !== 'number') state.vars[TURN_MIN_KEY] = 0;   // 이번 정산에서 흐른 분 (v1.9.11)
  // 시나리오 예약 키 (v0.90) — time_epoch과 같은 계열. 진행 중 세이브에 시나리오를 나중에
  // 켜면 1막부터 시작한다 (이야기 척추는 소급하지 않는다).
  if (scenarioConfig(schema)) {
    if (typeof state.vars[SCN_IDX] !== 'number') state.vars[SCN_IDX] = 0;
    if (typeof state.vars[SCN_TURNS] !== 'number') state.vars[SCN_TURNS] = 0;
  }
  // 비밀 (v1.10.0) — 진행 중 세이브에 나중에 켜면 "아직 하나도"에서 시작한다 (밝혀진 것은 소급하지 않는다)
  secretMod.ensureSecretKeys(schema, state.vars);
  frontMod.ensureFrontKeys(schema, state.vars); // 무대 뒤 (v1.12.0) — 같은 규약 (나중에 켜면 시작값에서)
  gaugeMod.ensureGaugeKeys(schema, state.vars); // 사건 게이지 (v1.14.0) — 같은 규약 (나중에 켜면 빈 게이지에서)
  // 전투 안무 예약 키 (v1.6.0) — fight 달린 판정이 있는 봇만. 같은 계열(vars에 살아 when·상태창이 읽는다)
  if (fightMod.fightChecks(schema).length) fightMod.ensureFightKeys(state);
  else if (fightMod.fightActive(state.vars)) fightMod.clearFight(state); // fight 판정을 스키마에서 뺐는데 교전이 열려 있던 세이브 — 상시 줄이 영영 남는다 (v1.14.7)
  // 커뮤니티 보드 (v0.95) — 옵트인 봇만. 구세이브·중간에 켠 스키마엔 빈 보드가 붙는다.
  if (boardMod.boardConfig(schema)) boardMod.ensureBoard(state);
  shopMod.ensureShops(schema, state); // 상점 (v0.96) — 같은 규약. v1.4.0: 단수→배열 전환 이관 포함
  questMod.ensureQuestBoard(schema, state); // 의뢰판 (v1.7.9) — 같은 규약
  if (msgrMod.msgrConfig(schema)) msgrMod.syncRooms(schema, state); // 메신저 (v1.2.0) — 같은 규약. 정해 둔 방은 여기서 표에 맞춘다 (v1.41.0)
  streamMod.ensureStream(schema, state); // 라이브 방송 (v1.42.0) — 켠 봇만
  achMod.ensureAch(schema, state); // 업적 (v1.63.0) — 켠 봇만
  paperMod.ensurePapers(schema, state); // 결과 종이 (v1.64.0) — 켠 봇만
  bondMod.ensureBonds(schema, state); // 관계 단계 (v1.67.0) — 켠 봇만
  gazMod.ensureGazette(schema, state); // 주간 신문 (v1.74.0) — 켠 봇만
  const m = (state.meta = state.meta || {});
  m.turn = m.turn ?? 0;
  m.setupDone = m.setupDone ?? false;
  m.armed = m.armed || {};
  m.actionLastUsed = m.actionLastUsed || {};
  m.eventLastFired = m.eventLastFired || {};
  m.firedOnce = m.firedOnce || {};
  m.pendingNotifies = m.pendingNotifies || [];
  m.firedThisSend = m.firedThisSend || {}; // 이번 전송에서 발동한 액션 (whenArmed 게이트용, 다음 전송에서 리셋)
  m.lastCheck = m.lastCheck ?? null; // 마지막 판정 결과 — vars가 아니라 여기 산다 (AI가 못 만진다)
  m.pendingChoice = m.pendingChoice ?? null; // 걸려 있는 갈림길 { id, turn } — 동시 1개 상한
  m.pendingChoicePick = m.pendingChoicePick ?? null; // /선택으로 고른 번호 (0기준) — 다음 전송에서 집행
  m.liveAsk = m.liveAsk ?? false; // 보조 갈림길 부탁 깃발 (v1.8.0) — 전송 단계 추첨·이벤트 트리거가 세우고, 응답 단계가 소비
  m.suggestions = m.suggestions || []; // 다음 행동 제안 (v0.43) — 보조 AI가 만들고, 전송하면 비워진다
  // 직전 보조 호출 이후로 이미 반영된 변화 (v0.65) — 다음 보조 프롬프트에 "끝난 일"로 실린다.
  // 채팅 텍스트가 아니라 여기 사는 게 핵심: 모델을 안 거치므로 숫자가 지어내질 수 없고,
  // 리롤·삭제로 스냅샷이 되감기면 이 줄들도 같이 되감긴다.
  m.lastChanges = m.lastChanges || [];
  sheetMod.ensureSheets(schema, state); // 동적 시트 (v1.27.0) — meta 뒤에 (처음 붙을 때 lastTurn = 지금 턴)
  return state;
}

// 보조에게 보여 줄 "이미 반영된 변화" 줄 만들기 ────────────────
// 정기 틱(onTurn)은 뺀다 — 매 턴 같은 줄이 반복되어 정보량이 없고, "정기 수입·소비는
// 시스템이 계산하니 반영하지 마라"는 규칙이 이미 그 몫을 한다.
const CHANGE_MEMO_MAX = 8;
const HAND_MEMO_MAX = 24;   // 화면에서 손댄 값 — 변수마다 한 줄이라 넉넉히

/** 장부용 변수 (vars[].quiet v1.30.0) — true거나 조건식이 지금 참인 id들. 변화 카드·원장·시스템 관리 항목에서 뺀다 */
function quietIds(schema, vars) {
  const out = new Set();
  let lk = null;
  for (const v of schema.vars || []) {
    if (v.quiet === true) out.add(v.id);
    else if (typeof v.quiet === 'string') {
      lk = lk || makeLookup(schema, vars);
      try { if (truthy(evaluate(v.quiet, lk, null))) out.add(v.id); } catch { /* 검증이 거른다 — 못 재면 보인다 */ }
    }
  }
  return out;
}

/** @param ffDays 빨리 가기가 닫은 날의 변화 로그 구간 [{ day, start, end }] — 그 안의 항목은 여기서 빼고 ffMemoLines가 날마다 한 줄로 싣는다 */
function changeMemoLines(schema, changeLog, ffDays = null, quiet = new Set(), max = CHANGE_MEMO_MAX) {
  const cfg = timeConfig(schema);
  const varById = Object.fromEntries([...schema.vars, ...(schema.derived || [])].map((v) => [v.id, v]));
  const out = [];
  const inFf = (i) => !!ffDays && ffDays.some((d) => i >= d.start && i < d.end);
  for (const [i, c] of (changeLog || []).entries()) {
    if (out.length >= max) break;
    if (inFf(i)) continue;
    if (c.source === 'onTurn') continue;
    // 무대 뒤 (v1.12.0) — 시계·문턱·결과는 보조 원장에도 안 싣는다 (보조는 기록자고, 무대 뒤는 아무도 모르는 일이다)
    if (String(c.source || '').startsWith(frontMod.SOURCE_PREFIX)) continue;
    // 시간 우편함(skip_day/skip_min)은 건너뛴다 — 소비 결과가 아래 '시각' 줄이라 두 번 말하게 된다
    if (c.id === SKIP_DAY || c.id === SKIP_MIN) continue;
    if (quiet.has(c.id) || String(c.source || '').startsWith('msgr:')) continue;   // 장부용 변수 (v1.30.0) · 톡이 왔다는 표시 (v1.41.0)
    if (c.id === EPOCH_KEY) {
      if (!cfg) continue;
      const stamp = (e) => {
        const cal = calendarOf(e, cfg.calendar);
        return `${formatDate(cfg.dateFmt, cal)} ${formatClock(cfg.clockFmt, cal)}`;
      };
      out.push(`- 시각 ${stamp(c.from)} → ${stamp(c.to)} (${c.to - c.from}분 진행)`);
      continue;
    }
    // 판정 줄 — id가 라벨이고 from이 없다 (변수 변화가 아니라 굴림 결과)
    if (c.from == null && typeof c.to === 'string') { out.push(`- ${c.id}: ${c.to}`); continue; }
    const name = varById[c.id]?.label || c.id;
    const reason = c.reason ? ` — ${String(c.reason).slice(0, 40)}` : '';
    if (typeof c.from === 'number' && typeof c.to === 'number') {
      const d = c.to - c.from;
      out.push(`- ${name} ${c.from} → ${c.to} (${d > 0 ? '+' : ''}${d})${reason}`);
    } else if (Array.isArray(c.from) || Array.isArray(c.to)) {
      const from = Array.isArray(c.from) ? c.from : [], to = Array.isArray(c.to) ? c.to : [];
      const added = to.filter((x) => !from.includes(x)), gone = from.filter((x) => !to.includes(x));
      const parts = [...added.map((x) => `+${x}`), ...gone.map((x) => `-${x}`)];
      if (parts.length) out.push(`- ${name} ${parts.join(', ')}${reason}`);
    } else {
      out.push(`- ${name} ${c.from} → ${c.to}${reason}`);
    }
  }
  return out.map((s) => s.slice(0, 140));
}

/**
 * ⏩ 빨리 가기 원장 (v1.28.0) — 반복이 닫은 날마다 한 줄(그날 바뀐 것 전부: 숫자는 처음→끝, 목록은 +/-, 판정 결과) + 흐른 시각 한 줄.
 * 상한도 글자 자르기도 없다 — 정산과 정산 사이의 날이 하나라도 빠지면 생산 변수를 고칠 수 있는 보조가 그날 몫을 또 센다(유저 요청).
 * 날 수는 빨리 가기 상한(FF_MAX_DAYS)이 막는다.
 */
function ffMemoLines(schema, changeLog, ffDays, quiet = new Set()) {
  if (!ffDays || !ffDays.length) return [];
  const cfg = timeConfig(schema);
  const varById = Object.fromEntries([...schema.vars, ...(schema.derived || [])].map((v) => [v.id, v]));
  const out = [];
  let e0 = null, e1 = null;
  for (const d of ffDays) {
    const agg = new Map();
    const rolls = [];
    for (let i = d.start; i < d.end; i++) {
      const c = changeLog[i];
      if (!c || c.source === 'onTurn' || String(c.source || '').startsWith(frontMod.SOURCE_PREFIX)) continue;
      if (c.id === SKIP_DAY || c.id === SKIP_MIN || quiet.has(c.id)) continue;
      if (c.id === EPOCH_KEY) { if (e0 == null) e0 = c.from; e1 = c.to; continue; }
      if (c.from == null && typeof c.to === 'string') { rolls.push(`${c.id}: ${c.to}`); continue; }
      const a = agg.get(c.id);
      if (a) a.to = c.to; else agg.set(c.id, { from: c.from, to: c.to });
    }
    const parts = [];
    for (const [id, { from, to }] of agg) {
      const name = varById[id]?.label || id;
      if (typeof from === 'number' && typeof to === 'number') {
        const dlt = to - from;
        if (dlt) parts.push(`${name} ${from} → ${to} (${dlt > 0 ? '+' : ''}${Math.round(dlt * 100) / 100})`);
      } else if (Array.isArray(from) || Array.isArray(to)) {
        const f = Array.isArray(from) ? from : [], t = Array.isArray(to) ? to : [];
        const ps = [...t.filter((x) => !f.includes(x)).map((x) => `+${x}`), ...f.filter((x) => !t.includes(x)).map((x) => `-${x}`)];
        if (ps.length) parts.push(`${name} ${ps.join(', ')}`);
      } else if (from !== to) {
        parts.push(`${name} ${from} → ${to}`);
      }
    }
    out.push(`- [빨리 가기 · ${d.day}] ${[...parts, ...rolls].join(' · ') || '변화 없음'}`);
  }
  if (cfg && e0 != null) {
    const stamp = (e) => { const cal = calendarOf(e, cfg.calendar); return `${formatDate(cfg.dateFmt, cal)} ${formatClock(cfg.clockFmt, cal)}`; };
    out.push(`- 시각 ${stamp(e0)} → ${stamp(e1)} (빨리 가기 ${ffDays.length}일, ${e1 - e0}분 진행)`);
  }
  return out;
}

/**
 * @param append true면 이번 사이클에 이어 붙인다 (전송 단계 → 응답 단계 순서 보존)
 * @param ffDays 빨리 가기가 닫은 날 구간 — 그 날 줄은 상한(CHANGE_MEMO_MAX) 밖에 전부 붙는다
 */
function recordChangeMemo(schema, state, changeLog, append = false, ffDays = null, hands = []) {
  const quiet = quietIds(schema, state.vars);
  const lines = changeMemoLines(schema, changeLog, ffDays, quiet);
  // 이어 붙일 때 상한은 엔진이 적은 줄(- …)에만 — 유저가 산 것 · 판 것은 하나라도 빠지면 보조가 또 센다 (v1.59.0)
  const all = append ? [...(state.meta.lastChanges || []), ...hands, ...lines] : lines, own = (l) => l.startsWith('- ') && !hands.includes(l);
  let over = append ? all.filter(own).length - CHANGE_MEMO_MAX : 0;
  const base = over > 0 ? all.filter((l) => !(own(l) && over-- > 0)) : all;
  const ff = ffMemoLines(schema, changeLog, ffDays, quiet);
  state.meta.lastChanges = ff.length ? [...base, ...ff] : base;
}

/**
 * 턴 사이에 화면에서 손댄 값 (v1.59.0) — 즉시 액션 · 올리기 · 후원 · 배정. meta.hands = { 변수: 손대기 전 값 }.
 * 본문 AI는 "우유를 팔았다"를 받아 장면을 쓰는데 보조에게는 이미 셌다는 말이 없어, 그 장면을 읽고 돈을 또 올릴 수 있었다.
 * 여러 번 눌러도 변수마다 한 줄이 되게 처음 값만 적어 두고, 전송 때 지금 값과 견줘 줄로 만든다.
 * @param before { 변수: 바뀌기 전 값 } — 바꾸기 전에 부른다
 */
function noteHands(schema, state, before) {
  const known = new Set((schema.vars || []).map((v) => v.id)), h = (state.meta.hands ??= {});
  for (const [id, v] of Object.entries(before || {})) if (known.has(id) && !(id in h)) h[id] = v === undefined ? null : clone(v);
}
function takeHands(schema, state) {
  const h = state.meta.hands;
  delete state.meta.hands;
  if (!h) return [];
  const log = Object.entries(h).filter(([id, v]) => v !== null && JSON.stringify(v) !== JSON.stringify(state.vars[id])).map(([id, from]) => ({ id, from, to: state.vars[id], source: 'hand' }));
  return changeMemoLines(schema, log, null, quietIds(schema, state.vars), HAND_MEMO_MAX);
}

/**
 * 다음 행동 제안(schema.suggest) 정리 — 보조 AI가 준 배열을 표시 가능한 형태로 다듬는다.
 * 스키마에 suggest가 없으면 무조건 빈 배열 (기능 자체가 옵트인).
 */
function sanitizeSuggestions(schema, arr) {
  if (!schema.suggest || !Array.isArray(arr)) return [];
  const count = Math.min(Math.max(schema.suggest.count ?? 3, 2), 4);
  return arr.filter((s) => typeof s === 'string')
    .map((s) => s.trim().replace(/\s+/g, ' ').slice(0, 80))
    .filter(Boolean)
    .slice(0, count);
}

/** 갈림길(choices 달린 이벤트)을 id로 찾는다 — 조건 이벤트·랜덤 표 양쪽에서 */
function findChoiceEvent(schema, id) {
  const all = [...(schema.rules?.events || []), ...(schema.rules?.randomEvents?.table || [])];
  const ev = all.find((e) => e.id === id);
  return ev && Array.isArray(ev.choices) && ev.choices.length ? ev : null;
}

/** 이벤트의 보조 갈림길 트리거 — liveChoices: true = 첫 벌, 'id' = 그 벌 (v1.13.0 여러 벌). 없는 벌이면 조용히 무시 (검증이 잡는다) */
function triggerLive(schema, state, ev) {
  if (!ev?.liveChoices) return;
  const cfg = choiceMod.liveConfig(schema, ev.liveChoices === true ? null : ev.liveChoices);
  if (cfg) state.meta.liveAsk = choiceMod.askValue(schema, cfg);
}

/**
 * 걸려 있는 갈림길의 이벤트 (v1.8.0) — 스키마 갈림길이면 그 이벤트, 보조가 쓴 갈림길(liveChoices)이면
 * 상태에서 합성한다. 집행·타임아웃·동결·렌더·명령이 전부 이걸 본다 — 갈림길의 출처를 한 군데서만 가른다.
 */
function pendingChoiceEvent(schema, state) {
  const pc = state?.meta?.pendingChoice;
  if (!pc) return null;
  if (pc.id === choiceMod.LIVE_ID) return choiceMod.synthEvent(schema, pc);
  return fillEvent(schema, state, findChoiceEvent(schema, pc.id));
}

// ── 사건 글의 {변수} (v1.70.0) — 통지 · 선택지 이름 · 고른 뒤의 글 ──
// 전엔 사건 글에 이름을 못 넣어 식구 여덟이면 같은 사건을 여덟 벌 적었다(둘이 얽힌 사건이면 쉰여섯 벌). 효과가 먼저 돌므로 "누구에게"를 효과로
// 뽑아 두고 글에서 부르면 된다. 선택지는 걸려 있는 동안 지금 값으로 채운다 — 상태창 · 조작줄 · 본문 고르기 · 집행이 모두 이 한 벌을 본다.
const fillText = (schema, state, t) => (typeof t === 'string' && t.includes('{') ? renderTemplate(t, makeLookup(schema, state.vars), null, undefined, dueClock(schema, state)) : t);
function fillEvent(schema, state, ev) {
  const has = (t) => typeof t === 'string' && t.includes('{');
  if (!ev || !(has(ev.notify) || ev.choices.some((c) => has(c?.label) || has(c?.inject)))) return ev;
  const f = (t) => fillText(schema, state, t);
  return { ...ev, notify: f(ev.notify), choices: ev.choices.map((c) => (has(c?.label) || has(c?.inject) ? { ...c, label: f(c.label), inject: f(c.inject) } : c)) };
}

/** 선택지가 지금 열려 있나 — when이 없으면 열림, 식이 깨지면 잠김 */
function choiceOpen(schema, vars, c) {
  if (!c.when) return true;
  try { return truthy(evaluate(c.when, makeLookup(schema, vars), null)); } catch { return false; }
}

/**
 * 갈림길 선택 검증 — /선택 명령과 클릭 조작이 같은 눈으로 봐야 어긋나지 않는다.
 * 상태는 바꾸지 않는다 (기록은 부르는 쪽이, 집행은 전송 단계가).
 * @returns {{ ok: boolean, label?: string, reason?: string, locked?: boolean }}
 */
function pickChoice(schema, state, idx) {
  const ev = pendingChoiceEvent(schema, state);
  if (!ev) return { ok: false, reason: '지금 고를 선택지가 없음' };
  const c = ev.choices[idx];
  if (!c) return { ok: false, reason: `1~${ev.choices.length} 사이 번호가 아님` };
  if (!choiceOpen(schema, state.vars, c)) return { ok: false, reason: `'${c.label}'은 지금 고를 수 없음 🔒`, locked: true };
  return { ok: true, label: c.label };
}

// ── 조회 (vars + derived, 순환 감지) ─────────────────────────

/**
 * 파생을 id로 찾기 (v1.47.0) — 조회기는 규칙 하나마다 새로 만들어진다. 그때마다 파생 전부를 표로 옮기느라 하룻밤 정산 시간의 절반이 넘게 들었다(파생 219개).
 * 표는 배열마다 한 번만 만들고, 꺼낼 때마다 그 자리에 아직 그 id가 있는지 본다 — 편집기가 배열 안을 바로 고쳐도 옛것을 주지 않는다. 같은 id가 둘이면 뒤엣것(전과 같다).
 */
const derivedMaps = new WeakMap();
function derivedFinder(schema) {
  const list = Array.isArray(schema.derived) ? schema.derived : [];
  const build = () => { const at = new Map(); list.forEach((d, i) => { if (d) at.set(d.id, i); }); const m = { n: list.length, at }; derivedMaps.set(list, m); return m; };
  return (name) => {
    let m = derivedMaps.get(list);
    if (!m || m.n !== list.length) m = build();
    const i = m.at.get(name);
    if (i !== undefined && list[i]?.id === name) return list[i];
    if (!list.some((d) => d?.id === name)) return undefined;
    return list[build().at.get(name)];
  };
}

function makeLookup(schema, vars) {
  const derivedOf = derivedFinder(schema);
  const memo = {};
  const computing = new Set();
  // 시간 노출 파생 (date/clock/weekday/…) — epoch 하나에서 전부 계산된다.
  // epoch이 같은 동안 캐시 — applySets가 규칙마다 lookup을 새로 만들어도 값은 한 번만 계산.
  const tcfg = timeConfig(schema);
  let tEpoch, tVals = null;
  const timeVal = (name) => {
    if (!tcfg || !tcfg.expose.includes(name)) return undefined;
    const e = vars[EPOCH_KEY];
    if (tVals === null || e !== tEpoch) { tEpoch = e; tVals = exposedValues(tcfg, e, startOf(tcfg, vars)); }
    return tVals[name];
  };
  // 사람별 배정 — 조회기 하나에 설정은 한 번만 읽는다. 있는 사람인지(when)는 이 조회기로 잰다
  let crewMemo;
  const crewCfg = () => {
    if (crewMemo === undefined) { const c = scheduleMod.scheduleConfig(schema); crewMemo = c?.crew?.length ? c : null; }
    return crewMemo;
  };
  // 한 해의 날 (v1.65.0) — 조회기 하나에 한 번. 날의 when이 day_*를 되물으면 빈 값(검증이 막지만 식은 안 멈추게)
  let dayMemo, dayBusy = false, dayEpoch;
  const dayVal = (name) => {
    if (dayBusy) return name === 'day_ids' ? [] : name === 'day_no' ? 0 : name === 'day_next_in' ? calendarMod.NONE_AHEAD : '';
    if (dayMemo === undefined || dayEpoch !== vars[EPOCH_KEY]) { dayBusy = true; dayEpoch = vars[EPOCH_KEY]; try { dayMemo = calendarMod.dayValues(schema, vars, lookup); } finally { dayBusy = false; } }
    return dayMemo?.[name];
  };
  const jobsOf = (m) => (schema.vars || []).find((v) => v.id === m.job)?.enum || null;
  const crewToday = (m) => {
    if (m.when && !truthy(evaluate(m.when, lookup, null))) return '';
    const job = scheduleMod.crewJob(crewCfg(), m, vars, tcfg ? weekdayOf(tcfg, vars[EPOCH_KEY]) : null, jobsOf(m));
    return job && crewCfg().off && truthy(evaluate(crewCfg().off, lookup, null)) ? crewCfg().restWord : job;   // 명절 (v1.65.0)
  };
  const lookup = (name) => {
    if (name in vars) return vars[name];
    // 이번 정산에서 흐른 시간 (v1.9.11) — turn_min은 vars에 살아 위에서 잡혔고, 시·일은 여기서 나눈다
    if (tcfg && (name === 'turn_hour' || name === 'turn_day')) {
      const m = Number(vars[TURN_MIN_KEY]) || 0;
      return name === 'turn_hour' ? m / 60 : m / MIN_PER_DAY;
    }
    const tv = timeVal(name);
    if (tv !== undefined) return tv;
    // 시나리오 노출 (v0.90) — scn_act(현재 막 id)·scn_label(라벨)은 예약 키 scn_idx에서 계산.
    // scn_turns는 vars에 직접 살아 위 `name in vars`에서 이미 잡혔다.
    if (name === 'scn_act' || name === 'scn_label') {
      const sv = scenarioExposedVal(schema, vars, name);
      if (sv !== undefined) return sv;
    }
    // 전투 안무 노출 (v1.6.0) — fight_on(교전 중인가). 나머지 fight_*는 vars에 직접 살아 위에서 잡혔다.
    if (name === 'fight_on') return fightMod.fightActive(vars);
    // 편성 가상 목록 (v0.59) — 편성 슬롯에 앉은 이름들을 읽기 전용 목록으로 노출.
    // has(deployed, '아린')이 상태창 showWhen·탭 when·지시문·이벤트·requires 어디서든 통한다.
    // 같은 id의 실제 변수/파생이 있으면 그쪽이 이긴다 (변수는 위에서 이미 잡혔고, 파생은 여기서 양보).
    if (name === 'deployed' && schema.party && !derivedOf('deployed')) {
      const { allSlots } = require('./party');   // 지연 require — party ↔ engine 순환 회피
      const empty = schema.party.empty ?? null;
      const byId = Object.fromEntries((schema.vars || []).map((v) => [v.id, v]));
      const out = [];
      for (const s of allSlots(schema)) {
        const v = vars[s.var] ?? byId[s.var]?.init ?? null;
        if (v != null && v !== empty && !out.includes(v)) out.push(v);
      }
      return out;
    }
    // 주간 일정 오늘 칸 (v1.28.0) — 오늘 요일 칸 변수의 값(칸 없는 날·정산날은 ''). 같은 id의 파생이 있으면 양보 (deployed와 같은 결)
    if (name === 'today_job' && schema.schedule && !derivedOf('today_job')) {
      if (crewCfg()) return scheduleMod.crewLine(crewCfg().crew.map((m) => ({ label: m.label, job: crewToday(m) })));
      return scheduleMod.todayJob(scheduleMod.scheduleConfig(schema), vars, tcfg ? weekdayOf(tcfg, vars[EPOCH_KEY]) : null);
    }
    // 사람별 배정 (v1.30.0) — today_<id> = 그 사람의 오늘 일
    if (typeof name === 'string' && name.startsWith('today_') && schema.schedule && !derivedOf(name)) {
      const m = crewCfg()?.crew.find((x) => `today_${x.id}` === name);
      if (m) return crewToday(m);
    }
    // 그날 하는 일들 (v1.78.0) — jobs_1 = 정산날 다음 날. 있는 사람의 일을 겹치지 않게, 쉬는 것은 뺀다
    if (typeof name === 'string' && name.startsWith('jobs_') && tcfg && crewCfg() && !derivedOf(name)) {
      const day = scheduleMod.workDays(crewCfg(), tcfg.weekdays)[Number(name.slice(5)) - 1];
      if (day) return memo[name] ??= [...new Set(crewCfg().crew.filter((m) => !m.when || truthy(evaluate(m.when, lookup, null))).map((m) => scheduleMod.crewJob(crewCfg(), m, vars, day, jobsOf(m))))].filter((x) => x && x !== crewCfg().restWord);
    }
    if (schema.calendar && calendarMod.DAY_NAMES.includes(name) && !derivedOf(name)) { const v = dayVal(name); if (v !== undefined) return v; }
    if (schema.bonds && typeof name === 'string' && name.startsWith('bond_') && !derivedOf(name)) { const v = bondMod.lookName(schema, vars, lookup, name); if (v !== undefined) return v; }   // 관계 단계 (v1.67.0)
    const d = derivedOf(name);
    if (!d) return undefined;
    if (name in memo) return memo[name];
    if (computing.has(name)) throw new Error(`derived 순환 참조: '${name}'`);
    computing.add(name);
    const val = evaluate(d.expr, lookup, null);
    computing.delete(name);
    memo[name] = val;
    return val;
  };
  return lookup;
}

// ── 값 강제(coerce) & set 규칙 적용 ─────────────────────────

// 목록 항목 자르기 (v1.14.5) — 끝의 꼬리표(`@기한`·`+합산값`)는 살리고 본문만 자른다. 점검: `@+30`이 `@1530`으로 굳으며
// 길어진 항목을 그냥 slice하면 `@153`이 남아 같은 턴 만료로 사라지거나, 꼬리표가 통째로 잘려 무기한·0이 됐다.
function clipListItem(s, cap) {
  if (s.length <= cap) return s;
  const m = s.match(/((?:\s*(?:@[+-]?\d+(?:\.\d+)?|[+-]?\d+(?:\.\d+)?)){1,2})\s*$/);
  const tail = m ? m[1] : '';
  if (!tail || tail.length >= cap) return s.slice(0, cap);
  return s.slice(0, Math.max(1, cap - tail.length)).trimEnd() + tail;
}

// ── 보조가 적은 값 읽기 (v1.59.0) ──
// 모델은 숫자에 쉼표를 찍고("3,000"), 모르면 null을 적고, 참거짓을 한국어로 쓴다. 전엔 쉼표 숫자가 최초설정에서 0이 되고, null이 글자 "null"로
// 남고, "거짓"이 켜짐이 됐다 — 거부 기록도 없이. 읽을 수 있으면 읽고, 못 읽으면 undefined(부르는 쪽이 거부로 남긴다), null은 "안 바뀜"이다.
const NO_WORDS = /^(?:0|false|off|no|n|x|끔|꺼|꺼짐|끄기|끈다|거짓|아니|아니오|아니요|없음)$/i;
const YES_WORDS = /^(?:1|true|on|yes|y|o|켬|켜|켜짐|켜기|켠다|참|예|네|응|있음)$/i;
function readBool(v) {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  const s = typeof v === 'string' ? v.trim() : '';
  return NO_WORDS.test(s) ? false : YES_WORDS.test(s) ? true : undefined;
}
/** 숫자 — "3,000" · "+5" · " 12 "까지. 못 읽으면 undefined */
function readNum(v) {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v.replace(/[\s,_]/g, '')) : NaN;
  return isFinite(n) ? n : undefined;
}
/** 목록 항목 — 글이면 그대로, { name: '검' } 같은 덩어리면 이름만. 못 읽으면 null */
function readItem(x) {
  const v = x && typeof x === 'object' && !Array.isArray(x) ? x.name ?? x.label ?? x.item ?? x.text : x;
  return typeof v === 'string' || typeof v === 'number' ? String(v).trim() : null;
}

function coerce(varDef, value) {
  switch (varDef.type) {
    case 'int': {
      let n = Math.round(Number(value) || 0);
      if (varDef.min != null) n = Math.max(n, varDef.min);
      if (varDef.max != null) n = Math.min(n, varDef.max);
      return n;
    }
    case 'float': {
      let n = Number(value) || 0;
      if (varDef.min != null) n = Math.max(n, varDef.min);
      if (varDef.max != null) n = Math.min(n, varDef.max);
      return n;
    }
    case 'bool':
      return typeof value === 'boolean' ? value : truthy(value);
    case 'enum':
      return varDef.enum.includes(value) ? value : undefined; // undefined = 거부
    case 'text': {
      const s = String(value);
      const cap = varDef.maxLength ?? DEFAULT_TEXT_MAXLEN;
      return s.length > cap ? s.slice(0, cap) : s;
    }
    case 'list': {
      let arr;
      if (Array.isArray(value)) arr = value;
      else if (typeof value === 'string') arr = value.split(',').map((s) => s.trim()).filter(Boolean);
      else return undefined;
      const itemCap = varDef.itemMaxLength ?? DEFAULT_LIST_ITEM_MAXLEN;
      const maxItems = varDef.maxItems ?? DEFAULT_LIST_MAX_ITEMS;
      return arr.map((x) => clipListItem(String(x), itemCap)).filter(Boolean).slice(0, maxItems);
    }
  }
}

/**
 * 목록 항목의 상대 기한 `@+N`을 절대 기한 `@(지금+N)`으로 굳힌다.
 *
 * 왜 필요한가: 기한은 절대값이어야 한다(매 턴 전부 1씩 깎을 방법이 없다). 그런데 절대값을
 * 보조 모델에게 직접 쓰게 하면 "지금 경과일 12에 1080을 더해서 1092"라는 산술을 시키게 된다.
 * 그건 이 플러그인이 없애려고 만든 바로 그 종류의 일이다. 모델은 "3년"만 알면 되고("@+1080"),
 * 날짜로 굳히는 건 시스템이 한다.
 *
 * 기준 시각은 그 목록을 만료시키는 onTurn 규칙의 expire 식을 그대로 쓴다 —
 * 등록과 만료를 같은 시계로 재야 어긋나지 않는다. 규칙이 없으면 손대지 않고,
 * 굳지 않은 `@+N`은 itemExpiry의 `@숫자` 패턴에 안 걸려 그냥 무기한이 된다 (안전한 실패).
 */
function resolveRelativeExpiry(schema, state, listId, items, rng) {
  if (!Array.isArray(items) || !items.some((s) => /@\+\d/.test(String(s)))) return items;
  const rule = (schema.rules?.onTurn || []).find((r) => r.list === listId && r.expire);
  if (!rule) return items;
  let now;
  try { now = Number(evaluate(rule.expire, makeLookup(schema, state.vars), rng)); }
  catch { return items; }
  if (!isFinite(now)) return items;
  return items.map((s) => String(s).replace(/@\+(\d+(?:\.\d+)?)/g,
    (_, n) => '@' + Math.round(now + parseFloat(n))));
}

/**
 * 이번 답이 새로 적은 기한을, 같은 답이 넘긴 날만큼 민다 (v1.59.0).
 * 보조는 "보름이 지났다. 이레 안에 갚기로 했다"를 skip_day 14와 "@+7"로 한 번에 적는다. 이레는 보름이 지난 뒤부터인데 기한은 건너뛰기 전 날짜로
 * 굳어서, 넣자마자 만료돼 말없이 사라졌다. fresh = [{ id, item }] 굳힌 새 항목들, from · to = 건너뛰기 전후의 시각.
 * 날을 안 따라가는 시계(턴 수)로 재는 목록은 안 밀린다 — 시계를 두 시각에서 읽어 본 차이만큼만 민다.
 */
function shiftFreshDue(schema, state, fresh, from, to, changeLog) {
  if (!fresh.length || typeof from !== 'number' || typeof to !== 'number' || from === to) return;
  for (const { id, item } of fresh) {
    const rules = schema.rules?.onTurn || [], rule = rules.find((r) => r.list === id && r.expire);
    if (!rule) continue;
    // 만료식이 읽는 변수를 정산이 먼저 옮기는 봇(베리디아 — day = elapsed)은 옮긴 뒤의 값으로 본다
    const sets = Object.fromEntries(rules.slice(0, rules.indexOf(rule)).filter((r) => r.set && r.expr != null).map((r) => [r.set, r.expr]));
    const clock = (epoch) => { const at = makeLookup(schema, { ...state.vars, [EPOCH_KEY]: epoch }); return Number(evaluate(rule.expire, (n) => (Object.hasOwn(sets, n) ? evaluate(sets[n], at, null) : at(n)), null)); };
    let move = 0;
    try { move = Math.round(clock(to) - clock(from)); } catch { continue; }
    if (!isFinite(move) || move <= 0) continue;
    const later = item.replace(/@(-?\d+(?:\.\d+)?)/g, (_, n) => '@' + (parseFloat(n) + move));
    const swap = (arr) => { const i = Array.isArray(arr) ? arr.lastIndexOf(item) : -1; return i < 0 ? arr : [...arr.slice(0, i), later, ...arr.slice(i + 1)]; };
    state.vars[id] = swap(state.vars[id]);
    for (const c of changeLog) if (c.id === id && c.source === 'llm') c.to = swap(c.to);
  }
}

/** 목록 add/remove 연산 적용 (중복 추가 허용 — '회복약'을 2개 가질 수 있음) */
function applyListOps(varDef, current, ops, notes = null) {
  let arr = Array.isArray(current) ? [...current] : [];
  for (const item of [].concat(ops?.remove ?? [])) {
    const key = String(item).trim();
    let idx = arr.indexOf(key);
    // 완전일치가 안 되면 채팅 명령과 같은 앞부분·부분 일치로 하나만 걸릴 때 그것 (v1.14.5) — "회복약"으로 "회복약 @452"를 뺀다.
    // 둘 이상 걸리면 모호하니 안 뺀다 (사유를 남긴다)
    if (idx < 0 && key) { const m = matchListItem(arr, key); if (typeof m === 'string') idx = arr.indexOf(m); else if (Array.isArray(m) && notes) notes.push(`remove '${key}' — 여러 항목에 걸림(${m.length})`); }
    if (idx >= 0) arr.splice(idx, 1);
    else if (notes && key) notes.push(`remove '${key}' — 목록에 없음`);
  }
  const maxItems = varDef.maxItems ?? DEFAULT_LIST_MAX_ITEMS;
  for (const item of [].concat(ops?.add ?? [])) {
    const word = readItem(item);
    if (word === null && item != null && notes) notes.push(`add ${JSON.stringify(item).slice(0, 30)} — 글이 아님`);
    if (!word) continue;
    // 가득 찬 목록 (v1.14.5) — 전엔 coerce의 slice가 새 항목을 말없이 버렸다. 버리는 건 같되 사유를 남긴다
    if (arr.length >= maxItems) { if (notes) notes.push(`add '${word.slice(0, 30)}' — 가득 참(최대 ${maxItems}개)`); continue; }
    arr.push(word);
  }
  // 이미 칸보다 많은 목록(시작값 25명, 추첨 30명)은 자르지 않는다 (v1.59.0) — 한 명을 빼는 순간 뒤쪽 다섯이 말없이 사라졌다
  return coerce({ ...varDef, maxItems: Math.max(maxItems, arr.length) }, arr);
}

// ── 식 오류 가두기 (v1.59.0) ──
// 등급이 F · E · D인 변수에 "rank >= 2"를 적은 식 하나가 던지면 그 턴의 시간 · 정산 · 사건이 통째로 멈췄다(매 턴, 콘솔에만 남고).
// 던진 줄만 건너뛰고 까닭을 남긴다 — 응답 단계 끝에서 거부 원장으로 옮겨 패널에 보인다
function failLine(state, where, e) {
  const list = (state.meta.exprFails ??= []), why = `${where} — ${String(e?.message || e).slice(0, 80)}`;
  if (list.length < 6 && !list.includes(why)) list.push(why);
}

// overlay: 판정 등급 효과에서 roll/mod/total/vs를 임시 식별자로 여는 데 쓴다 (변수보다 우선)
function applySets(schema, state, rules, rng, changeLog, source, overlay = null) {
  const varById = Object.fromEntries(schema.vars.map((v) => [v.id, v]));
  // overlay를 모든 식 평가에 (v1.14.5) — 전엔 set 분기만 받아서 등급 효과의 {front,add:'-total'}·{gauge}·list expire가 roll/total을 못 읽고 조용히 무시됐다
  const lk = () => { const base = makeLookup(schema, state.vars); return overlay ? (n) => (n in overlay ? overlay[n] : base(n)) : base; };
  for (const rule of rules || []) try {
    // 체크포인트 (v1.11.0) — 여기선 줄만 세운다. 적용은 단계 끝 flushCheckpoints (같은 목록의 다른 효과가 순서와 무관하게 산다)
    if (cpMod.isCheckpointEffect(rule)) { cpMod.queueOp(state, rule, source); continue; }
    // 동적 시트 (v1.27.0) { sheet: true | [이름] } — 갱신 요청 줄만 세운다. 판정은 응답 단계 8.97, 집행은 어댑터가 응답 뒤에
    if (sheetMod.isSheetEffect(rule)) { sheetMod.queueSheet(state, rule, source); continue; }
    // 무대 뒤 개입 (v1.12.0) { front, add } — 시계를 늦추거나 되돌린다. 문턱 판정은 응답 단계 8.55 한 곳에서만
    if (frontMod.isFrontEffect(rule)) {
      const c = frontMod.applyFrontEffect(schema, state.vars, rule, lk(), rng, source);
      if (c) changeLog.push(c);
      continue;
    }
    // 사건 게이지 개입 (v1.14.0) { gauge: 식 } — 서사가 다음 사건을 당기거나(+) 늦춘다(−). 원장엔 안 남긴다(보이지 않는 게 요점)
    if (gaugeMod.isGaugeEffect(rule)) {
      gaugeMod.applyGaugeEffect(schema, state.vars, rule, lk(), rng);
      continue;
    }
    // 추첨 (v1.18.0) { sample, into, n, leader?, exclude?, stable?, append? } — 후보 풀(또는 목록)에서 N개를 중복 없이 목록 변수에.
    // 이름은 풀에 있는 것만, 난수는 엔진(stable 칸이 고정/새로를 고른다 — 세션이 rng.stable/rng.free를 달아 준다)
    if (sampleMod.isSampleEffect(rule)) { sampleMod.applySampleEffect(schema, state, rule, lk(), rng, changeLog, source); continue; }
    // 목록 효과: { list: 'inventory', add: [...], remove: [...], expire: '수식' }
    if (rule.list) {
      const def = varById[rule.list];
      if (!def || def.type !== 'list') continue;
      const from = state.vars[rule.list];
      // expire: 항목의 `@숫자`가 이 값보다 작아지면 만료 — 기한이 다한 계약·부역이 스스로 빠진다.
      // (`@`가 없는 항목은 무기한이라 건드리지 않는다)
      // keepOverdue (v1.13.1): 시계로만 쓰고 지우지 않는다 — 빚·약속처럼 기한이 지나도 이행·파기 전엔 남아야 하는 목록.
      //   `@+N` 굳히기·`(N일)` 환산은 expire 식을 그대로 읽으니 따라 돌고, 지난 항목은 `(지남)`으로 남는다.
      let base = from;
      if (rule.expire && !rule.keepOverdue) {
        const now = Number(evaluate(rule.expire, lk(), rng));
        if (isFinite(now) && Array.isArray(from)) {
          base = from.filter((it) => { const e = itemExpiry(it); return e === null || e >= now; });
        }
      }
      const ops = rule.add
        ? { ...rule, add: resolveRelativeExpiry(schema, state, rule.list, [].concat(rule.add), rng) }
        : rule;
      const to = applyListOps(def, base, ops);
      if (to !== undefined && JSON.stringify(to) !== JSON.stringify(from)) {
        state.vars[rule.list] = to;
        changeLog.push({ id: rule.list, from, to, source });
      }
      continue;
    }
    const def = varById[rule.set];
    if (!def) continue; // 검증 단계에서 걸러지지만 방어
    if (def.type === 'list') continue; // 목록은 수식 set 불가 (list 효과 사용)
    const lookup = lk();
    const raw = evaluate(rule.expr, lookup, rng);
    const from = state.vars[rule.set];
    const to = coerce(def, def.type === 'bool' ? truthy(raw) : raw);
    if (to === undefined) continue;
    if (to !== from) {
      state.vars[rule.set] = to;
      changeLog.push({ id: rule.set, from, to, source });
    }
  } catch (e) { failLine(state, `${source} 효과 ${rule?.set ?? rule?.list ?? ''}`.trim(), e); }
}

/** 업적 (v1.63.0) — 지금 값으로 이룬 것을 기록하고 보상을 낸다. where = 'send' · 'out' · 'panel'(화면에서 조작한 직후 — 어댑터가 부른다). 반환 = 이번에 이룬 것들 */
function earn(schema, state, where, changeLog = []) {
  if (state.papers && !isSetupPending(schema, state)) paperMod.sweepPapers(schema, state, where);   // 결과 종이 (v1.64.0) — 조건이 새로 참이 된 것
  if (state.gazette && !isSetupPending(schema, state)) gazMod.press(schema, state);   // 주간 신문 (v1.74.0) — 새 호가 나올 날인가. 전송 단계에서 나오면 이번 답의 보조 호출이 글을 쓴다
  if (!state.ach || isSetupPending(schema, state)) return [];
  const got = achMod.sweep(schema, state, where);
  for (const g of got) applySets(schema, state, g.effects, null, changeLog, `ach:${g.id}`);
  return got;
}

// ── 시간 고정표 (v1.9.11) ────────────────────────────────────
// 유저 결정(2026-09-11): 시간은 기본으로 AI가 장면을 읽고 잡는다 — 그게 서사를 가장 자연스럽게 따라간다.
// 사람이 정한 행동·상황(time.pins)만 고정값이 이긴다. set은 그 턴의 보조 추정을 버리고, add는 위에 얹는다.
// 날짜 도약(skip_day)은 유저 선언("사흘 뒤")이라 어느 쪽도 안 건드린다 — 고정표는 분(分)만 다룬다.
function pinMatchesText(pin, text) {
  if (!pin.mentions.length || !text) return false;
  const hay = String(text).toLowerCase();
  return pin.mentions.some((k) => hay.includes(k.toLowerCase()));
}

/** 걸린 항목들을 skip_min에 굳힌다. set은 가장 큰 값으로 갈아끼우고 add는 더한다. 반환: 적용된 set 항목(없으면 null) */
function applyTimePins(schema, state, pins, changeLog, source) {
  if (!pins.length) return null;
  if (!schema.vars.some((v) => v.id === SKIP_MIN)) return null;   // 굳힐 진행 변수가 없다 (검증이 경고)
  const sets = pins.filter((p) => p.mode === 'set');
  const adds = pins.filter((p) => p.mode === 'add');
  const from = Number(state.vars[SKIP_MIN]) || 0;
  let to = from;
  let setPin = null;
  if (sets.length) { setPin = sets.reduce((a, b) => (b.min > a.min ? b : a)); to = setPin.min; }
  for (const p of adds) to += p.min;
  if (to !== from) {
    const defS = schema.vars.find((v) => v.id === SKIP_MIN); // 모든 쓰기는 coerce를 거친다 (v1.14.5 — 유일한 예외였다)
    const toC = defS ? coerce(defS, to) : to;
    state.vars[SKIP_MIN] = toC; changeLog.push({ id: SKIP_MIN, from, to: toC, source });
  }
  const name = (p) => (p.label || p.action || p.mentions[0]) + ' ' + (p.mode === 'add' ? '+' : '') + p.min + '분';
  changeLog.push({ id: '시간 고정', from: null, to: pins.map(name).join(' · '), source });
  return setPin;
}

// ── 시간 진행 소비 ──────────────────────────────────────────
// skip_day/skip_min에 쌓인 진행량을 epoch에 굳히고 0으로 되돌린다.
// 두 곳에서 부른다: 전송 단계(액션 효과 직후 — 🌙 버튼이 굳힌 하루가 이번 프롬프트의
// 날짜에 바로 반영되어야 AI가 이튿날 아침을 쓴다)와 응답 단계(보조 델타 직후 —
// 보조가 "이 장면에서 1시간 흘렀다"고 보고한 것은 다음 전송부터 반영되면 된다).
// 양쪽 다 소비 후 0으로 리셋하므로 이중 계산은 없다.
function consumeTimeSkips(schema, state, changeLog, { perTurnTick = false } = {}) {
  const cfg = timeConfig(schema);
  if (!cfg) return;
  let addMin = 0;
  const hasDay = schema.vars.some((v) => v.id === SKIP_DAY);
  const hasMin = schema.vars.some((v) => v.id === SKIP_MIN);
  // 음수는 안 센다 — 시간이 뒤로 가면 목록 기한(@숫자)이 전부 어긋난다
  if (hasDay) addMin += Math.max(0, Number(state.vars[SKIP_DAY]) || 0) * MIN_PER_DAY;
  if (hasMin) addMin += Math.max(0, Number(state.vars[SKIP_MIN]) || 0);
  if (perTurnTick && cfg.advance === 'perTurn') addMin += MIN_PER_DAY; // 구 호환: 1턴 = 1일
  if (addMin > 0) {
    const from = state.vars[EPOCH_KEY];
    state.vars[EPOCH_KEY] = from + addMin;
    changeLog.push({ id: EPOCH_KEY, from, to: state.vars[EPOCH_KEY], source: 'time' });
    // 이번 정산에서 흐른 분을 쌓는다 (v1.9.11) — 전송 단계(액션)와 응답 단계(보조) 두 번의 소비가 합쳐져
    // onTurn·이벤트가 turn_min/turn_hour/turn_day로 읽고, 응답 단계 끝에서 0으로 돌아간다.
    state.vars[TURN_MIN_KEY] = (Number(state.vars[TURN_MIN_KEY]) || 0) + addMin;
  }
  if (hasDay && state.vars[SKIP_DAY] !== 0) state.vars[SKIP_DAY] = 0;
  if (hasMin && state.vars[SKIP_MIN] !== 0) state.vars[SKIP_MIN] = 0;
}

// ── 시각 보고 (v1.19.0) ─────────────────────────────────────
// 시계를 보이는 봇에서 보조가 "흐른 분"(skip_min) 대신 "이 장면이 끝난 시각"(최상위 "clock": "HH:mm")을 적는다.
// 빼기는 시스템이 한다 — 원칙 3 "날짜 산술은 절대 안 시킨다"의 분 판. 커뮤니티 제보(2026-10-17): 심코어 시각과 메인이 인식하는
// 시각이 어긋난다. 뿌리는 보조의 분 델타였다 — "저녁이 되었다"를 [지금]에서 직접 빼 570을 적어야 했고, 자정을 넘기면 일·분으로
// 쪼개야 했다(skip_day는 시각을 보존하니 22:00에 자고 07:00에 깨는 것을 그 둘로는 적을 수조차 없었다). 게다가 델타는 두 번 세면
// 두 배라(500분 폭주) 상한을 걸었고, 그 상한이 "저녁까지 잤다"를 잘라 서사는 저녁인데 시계는 오후에 남았다.
// 시각은 두 번 적어도 같은 시각이다 — 같은 "18:00"이 다시 오면 0분. design-시간.md §열린 문제 "목표 시각으로 받기"의 이행.
// 받은 시각은 skip_day/skip_min으로 옮겨 종전 길(시간 고정표 5.45 · 소비 5.5)을 그대로 탄다.
const CLOCK_CROSS_MAX = 360;  // 날짜 신고 없이 시각이 거꾸로 오면 자정을 넘긴 것으로 치는 한도(분) — 넘으면 회상·약속 속 시각을 잘못 옮겨 온 것으로 본다
const SMALL_HOURS_END = 300;  // 새벽 05:00 — 이 앞(자정 넘긴 새벽)의 "이튿날"은 달력으로 같은 날이다 (v1.19.1, 시간대 '새벽'과 같은 경계)

/** 이번 턴 보조가 시각으로 보고하나 — 시계를 보이는 봇 + skip_min이 그 턴 열림 (액션이 시간을 굳힌 턴은 auxAllowList가 이미 닫았다) */
function clockReportOpen(schema, openIds) {
  return clockExposed(timeConfig(schema)) && schema.vars.some((v) => v.id === SKIP_MIN)
    && Array.isArray(openIds) && openIds.includes(SKIP_MIN);
}

/**
 * 봇이 시간을 직접 정하는 이벤트(효과가 skip_min·skip_day를 세움)가 지금 조건이 참인가 — 하루 경계 동기화(day_break_sync) 꼴.
 * 참이면 시각 보고가 양보한다(고정표가 보조 추정을 이기는 것과 같은 자리). 안 그러면 시각 보고가 다음 날 아침으로 옮긴 시계에
 * 그 이벤트가 "다음으로 돌아오는 아침까지"를 또 더해 하루가 두 번 간다.
 */
function timeEventDue(schema, state) {
  const evs = (schema.rules?.events || []).filter((ev) => (ev.effects || []).some((e) => e && (e.set === SKIP_MIN || e.set === SKIP_DAY)));
  if (!evs.length) return null;
  const lk = makeLookup(schema, state.vars);
  return evs.find((ev) => {
    if (!ev.when) return true;
    try { return truthy(evaluate(ev.when, lk, null)); } catch { return false; }
  }) || null;
}

/**
 * 보조의 시각 보고를 skip_day/skip_min으로 옮긴다. 보조가 적은 분(skip_min)은 시각이 있으면 버린다.
 * 반환: 옮긴 분 / 안 옮겼으면 null (그때는 보조의 분 보고가 있으면 그것이 남는다 — 예전 방식으로 답하는 보조도 받는다)
 */
function applyClockReport(schema, state, clockText, changeLog, dayPassed = false) {
  if (clockText == null || dayPassed === true) return null;          // 하루 넘김 신고 = 하루 닫기 정산이 시간을 정한다
  const openIds = state.meta.auxOpen || [];
  if (!clockReportOpen(schema, openIds)) return null;
  const cm = parseClockText(String(clockText));
  const now = state.vars[EPOCH_KEY];
  if (cm == null || typeof now !== 'number') return null;
  // 시간을 정하는 이벤트가 걸린 턴, 그리고 🌙 깃발이 서 있는 동안(그 밤은 동기화 이벤트 몫 — v1.19.1)은 비킨다.
  // 깃발 중에 시각을 받으면 아침으로 옮긴 시계에 동기화가 "다음으로 돌아오는 아침"을 또 더한다
  if (timeEventDue(schema, state) || dayBreakPending(schema, state)) return null;
  const defD = schema.vars.find((v) => v.id === SKIP_DAY);
  const defM = schema.vars.find((v) => v.id === SKIP_MIN);
  const dayOpen = !!defD && openIds.includes(SKIP_DAY);
  let d = dayOpen ? Math.max(0, Math.floor(Number(state.vars[SKIP_DAY]) || 0)) : 0;
  const dayStart = Math.floor(now / MIN_PER_DAY) * MIN_PER_DAY;
  // 새벽의 "이튿날"은 달력으로는 같은 날이다 (v1.19.1) — 01:00에 잠들어 "이튿날 07:00"이라 적어 온 보조는 오늘 07:00을 뜻한다.
  // 자정~05:00에 하루만 넘겼다고 하고 시각이 지금보다 뒤(오늘 안에 닿는 시각)일 때만 거둔다. 며칠 뒤(2 이상)는 그대로 받는다
  let note = '';
  if (d === 1 && now - dayStart < SMALL_HOURS_END && cm > now - dayStart) { d = 0; note = ' · 새벽의 이튿날은 같은 날'; }
  let total = dayStart + d * MIN_PER_DAY + cm - now;
  if (d === 0) {
    if (total < 0) {
      // 시각이 거꾸로 왔다 = 자정을 넘겼다. 날짜를 정할 창구가 보조에게 있을 때만(skip_day가 열렸거나 하루 닫기 버튼이 없는 봇) 6시간 안에서.
      // 하루 닫기 버튼이 있는 봇에서 날짜를 넘기는 건 그 정산(버튼·day_passed)의 몫이다
      if (!(dayOpen || !dayCloseAction(schema)) || total + MIN_PER_DAY > CLOCK_CROSS_MAX) return null;
      total += MIN_PER_DAY;
    }
    // 같은 날 안의 몫엔 봇이 건 상한(maxGain)을 그대로 — 넘으면 그만큼만 간다. 시각 보고라 다음 턴이 나머지를 메운다 (쌓이지 않고 수렴)
    const a = (schema.updater?.allow || []).find((x) => x.id === SKIP_MIN);
    const cap = a ? (a.maxGain ?? a.maxDelta) : null;
    if (typeof cap === 'number' && total > cap) total = cap;
  }
  const days = defD ? Math.floor(total / MIN_PER_DAY) : 0;
  const hm = `${String(Math.floor(cm / 60)).padStart(2, '0')}:${String(cm % 60).padStart(2, '0')}`;
  // 보조가 적어 둔 같은 변수의 줄은 갈아 끼운다 — 변화 카드에 "흐른 시간 0 → 570 — 시각 보고 18:00" 한 줄로
  const put = (def, to) => {
    const toC = coerce(def, to);
    const i = changeLog.findIndex((c) => c.id === def.id && c.source === 'llm');
    const from = i >= 0 ? changeLog[i].from : (Number(state.vars[def.id]) || 0);
    state.vars[def.id] = toC;
    if (i >= 0) changeLog.splice(i, 1);
    if (toC !== from) changeLog.push({ id: def.id, from, to: toC, source: 'llm', reason: `시각 보고 ${hm}${note}` });
  };
  if (defD) put(defD, days);
  put(defM, total - days * MIN_PER_DAY);
  return total;
}

/**
 * 보조의 분(skip_min)이 자정을 넘기면 그날 23:59에서 멈춘다 (v1.29.1) — 📅 주간 일정 + 하루 닫기 버튼 봇만(날짜 창구 skip_day를 열었으면 뺀다).
 * 하루 마감이 '오늘 요일'의 일을 정산하는데 요일이 먼저 바뀌면, 그날 일과 정산날 마감이 빠지고 이튿날 일이 두 번 정산된다.
 * 일정이 없는 봇은 안 막는다 — 새벽까지 깨어 있다가 같은 날 아침에 깨는 것이 정상이다(내장 daily · zombie, test-timetpl).
 * 거두는 건 이번 보조 몫뿐이다(효과가 세운 분은 그대로). 🌙 깃발이 선 동안은 시각을 동기화가 정하니 손대지 않는다.
 */
function trimMidnight(schema, state, changeLog) {
  const now = state.vars[EPOCH_KEY];
  if (!scheduleMod.scheduleConfig(schema) || !dayCloseAction(schema) || typeof now !== 'number') return;
  const open = state.meta.auxOpen || (schema.updater?.allow || []).map((a) => a.id);
  if (open.includes(SKIP_DAY) || dayBreakPending(schema, state)) return;
  const i = changeLog.findIndex((c) => c.id === SKIP_MIN && c.source === 'llm');
  if (i < 0) return;
  const entry = changeLog[i];
  const gain = Number(entry.to) - Number(entry.from);
  const over = Number(state.vars[SKIP_MIN]) - (MIN_PER_DAY - 1 - (((now % MIN_PER_DAY) + MIN_PER_DAY) % MIN_PER_DAY));
  if (!(gain > 0) || !(over > 0)) return;
  const cut = Math.min(over, gain);
  state.vars[SKIP_MIN] -= cut;
  changeLog[i] = { ...entry, to: entry.to - cut, reason: '자정에서 멈춤 — 날짜는 하루 마감이 넘긴다' };
}

// ── 🌙 메아리 (v1.19.1) ─────────────────────────────────────
// 하루 닫기 버튼(dayClose)이 넘긴 밤을 보조가 skip_day로 또 넘기는 일 — day_passed 유령 밤 빗장(5.4 ①)의 숫자판이다.
// 버튼은 두 꼴로 밤을 넘긴다: 시계를 바로 옮기거나(아틀리에 — 다음으로 돌아오는 07:00), 깃발만 세우고 동기화 이벤트가
// "다음으로 돌아오는 그 시간대"로 옮긴다(로맨스 — day_break + wake_at). 어느 쪽이든 그 밤은 버튼 몫인데, 보조가 "자고 일어나
// 이튿날이면 1"(로맨스 skip_day desc 그대로)을 적으면 같은 밤이 두 번 넘어간다 — 다음 날 같은 시각으로 간 시계에 동기화가
// "다음으로 돌아오는 아침"을 또 더한다 (2026-10-17 확인). 템플릿 desc를 고쳐도 이미 만든 봇은 옛 사본을 들고 있어 엔진에서 막는다.
// 버튼이 이번 전송에 발동했거나 그 깃발이 서 있는 동안, 보조가 올린 skip_day에서 하루를 뺀다 — "사흘 뒤"는 3 → 2 + 버튼의 하루.
// 동기화가 도는 턴엔 보조가 적은 skip_min도 버린다 (그 턴 시각은 동기화가 정한다). 거두는 건 이번 보조 몫뿐이다 (효과·이벤트가 세운 값은 그대로).

/** 하루 닫기 버튼이 세우고 시간 이벤트가 내리는 깃발(bool) — 로맨스·일상의 day_break 꼴. 버튼이 시계를 바로 옮기는 봇엔 없다 */
function dayCloseFlags(schema, dc = dayCloseAction(schema)) {
  if (!dc) return [];
  const bools = new Set(schema.vars.filter((v) => v.type === 'bool').map((v) => v.id));
  const timeEvs = (schema.rules?.events || []).filter((ev) => (ev.effects || []).some((e) => e && (e.set === SKIP_MIN || e.set === SKIP_DAY)));
  return [...new Set((dc.effects || []).map((e) => e?.set)
    .filter((id) => bools.has(id) && timeEvs.some((ev) => ev.effects.some((e) => e?.set === id))))];
}

/** 🌙 깃발이 서 있나 — 그 밤은 동기화 이벤트가 맡는다 (시각 보고가 비키고, 보조는 종전대로 분으로 답한다) */
function dayBreakPending(schema, state) {
  return dayCloseFlags(schema).some((id) => truthy(state?.vars?.[id]));
}

/** 깃발을 내리는 시간 이벤트(동기화)가 지금 걸리나 — 걸리면 이번 턴 시각은 그 이벤트가 "다음으로 돌아오는 그 시간대"로 정한다 */
function dayBreakSyncDue(schema, state) {
  const flags = dayCloseFlags(schema).filter((id) => truthy(state?.vars?.[id]));
  if (!flags.length) return false;
  const lk = makeLookup(schema, state.vars);
  return (schema.rules?.events || []).some((ev) => {
    const eff = ev.effects || [];
    if (!eff.some((e) => e && (e.set === SKIP_MIN || e.set === SKIP_DAY)) || !eff.some((e) => flags.includes(e?.set))) return false;
    if (!ev.when) return true;
    try { return truthy(evaluate(ev.when, lk, null)); } catch { return false; }
  });
}

/**
 * 버튼이 넘긴 밤을 보조가 또 센 몫을 거둔다. ① 보조가 이번에 올린 skip_day에서 하루 ② 동기화가 도는 턴이면 보조가 적은 skip_min을 버린다 —
 * 그 분은 "다음으로 돌아오는 그 시간대"를 넘겼을 때만 결과를 바꾸는데(넘기면 동기화가 그다음 날 그 시간대로 또 간다), 그게 바로
 * 하루가 두 번 가는 자리다(22:40에 자고 "10시 기상"을 600분으로 적음 → 08:40 → 동기화가 이튿날 08:00). 안 넘긴 분은 어차피 흡수된다
 */
function trimDayCloseEcho(schema, state, changeLog) {
  const dc = dayCloseAction(schema);
  if (!dc || (!state.meta.firedThisSend?.[dc.id] && !dayBreakPending(schema, state))) return;
  const note = `그 밤은 [${dc.label ?? dc.id}] 몫`;
  const i = schema.vars.some((v) => v.id === SKIP_DAY) ? changeLog.findIndex((c) => c.id === SKIP_DAY && c.source === 'llm') : -1;
  if (i >= 0) {
    const c = changeLog[i];
    const from = Number(c.from) || 0;
    const to = (Number(state.vars[SKIP_DAY]) || 0) - 1;
    if (to >= from) {   // 보조가 올렸을 때만
      state.vars[SKIP_DAY] = to;
      if (to === from) changeLog.splice(i, 1);
      else changeLog[i] = { ...c, to, reason: [c.reason, note].filter(Boolean).join(' · ') };
    }
  }
  const j = changeLog.findIndex((c) => c.id === SKIP_MIN && c.source === 'llm');
  if (j >= 0 && dayBreakSyncDue(schema, state)) {
    state.vars[SKIP_MIN] = changeLog[j].from;
    changeLog.splice(j, 1);
  }
}

/** changes 안에 clock을 넣어 오는 모델도 받는다 — 단 봇에 clock이라는 변수가 없을 때만 (있으면 그건 그 봇의 변수다) */
function liftClock(schema, changes, clock) {
  if (!changes || typeof changes !== 'object' || !('clock' in changes) || schema.vars.some((v) => v.id === 'clock')) return { changes, clock };
  const rest = { ...changes };
  delete rest.clock;
  return { changes: rest, clock: clock ?? changes.clock };
}

// ── 판정 (checks) — "완벽 주사위" ────────────────────────────
// 굴림은 엔진이 하고, AI는 결과를 받아 서사만 쓴다. 결과는 vars가 아니라 meta.lastCheck에
// 남는다 — 보조 AI의 allow에 올릴 수 있는 형태가 아예 아니어서, 모델이 판정 결과를 고쳐 쓰는
// 사고가 구조적으로 불가능하다 (설계 문서의 "allow 금지"를 검증이 아니라 구조로 달성).
// 같은 시드 rng를 받으므로 리롤해도 같은 굴림이다.
// 등급은 위에서부터 첫 매치, when 없는 등급은 항상 참(기본 등급).
// 등급의 when/effects에서는 roll/mod/total(/vs)이 임시 식별자로 열린다 — 변수보다 우선.
function rollCheck(schema, state, check, rng, changeLog) {
  const lookup = makeLookup(schema, state.vars);
  let roll, mod, vs = null;
  try {
    roll = Number(evaluate(check.roll, lookup, rng)); // rand가 허용되는 유일한 굴림 자리
    mod = check.mod != null ? Number(evaluate(String(check.mod), lookup, null)) : 0;
    if (check.vs != null) vs = typeof check.vs === 'number' ? check.vs : Number(evaluate(String(check.vs), lookup, null));
  } catch { return null; } // 검증 단계에서 걸러지지만 방어
  if (!isFinite(roll) || !isFinite(mod)) return null;
  if (vs != null && !isFinite(vs)) vs = null;
  const total = roll + mod;
  const overlay = { roll, mod, total };
  if (vs != null) overlay.vs = vs;
  const ov = (n) => (n in overlay ? overlay[n] : lookup(n));
  let grade = null;
  for (const g of check.grades || []) {
    if (!g.when) { grade = g; break; }
    try { if (truthy(evaluate(g.when, ov, null))) { grade = g; break; } }
    catch { /* 이 등급만 건너뛴다 — 방어 */ }
  }
  const summary = `${roll}${mod ? (mod > 0 ? ` + ${mod} = ${total}` : ` - ${-mod} = ${total}`) : ''}`
    + `${vs != null ? ` vs ${vs}` : ''} → ${grade ? grade.label : '(등급 없음)'}`;
  const label = check.label ?? check.id;
  if (grade) applySets(schema, state, grade.effects, rng, changeLog, `check:${check.id}`, overlay);
  state.meta.lastCheck = { id: check.id, label, roll, mod, total, vs, grade: grade ? grade.label : null, summary, turn: state.meta.turn };
  changeLog.push({ id: label, from: null, to: summary, source: `check:${check.id}` });
  return { line: `[판정] ${label}: ${summary}`, inject: grade?.inject || null, grade: grade ? grade.label : null };
}

/**
 * 판정 성공 확률 (v1.13.0) — 선택지 옆 "🎲 화술 60%" 칩용. 성공 = total ≥ vs (vs 없는 판정은 null).
 * 굴림식이 무엇이든(이점 굴림 포함) 같은 시드 표본 600번으로 잰다 — 렌더마다 같은 숫자, 5% 단위로 반올림.
 * 상태를 안 건드린다 (applySets 없음 · 게임 rng 안 씀).
 */
function checkOdds(schema, state, check) {
  if (!check || check.vs == null) return null;
  const lookup = makeLookup(schema, state.vars);
  let mod, vs;
  try {
    mod = check.mod != null ? Number(evaluate(String(check.mod), lookup, null)) : 0;
    vs = typeof check.vs === 'number' ? check.vs : Number(evaluate(String(check.vs), lookup, null));
  } catch { return null; }
  if (!isFinite(mod) || !isFinite(vs)) return null;
  let seed = 0x9e3779b9;
  const rng = () => { seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0; return (seed >>> 8) / 16777216; };
  const N = 600;
  let ok = 0;
  for (let i = 0; i < N; i++) {
    let roll;
    try { roll = Number(evaluate(check.roll, lookup, rng)); } catch { return null; }
    if (!isFinite(roll)) return null;
    if (roll + mod >= vs) ok++;
  }
  return { label: check.label ?? check.id, pct: Math.round((ok / N) * 20) * 5 };
}

// ── 전투 안무 — 라운드 하나 (v1.6.0, checks[].fight; 배경·규약은 core/fight.js 머리말) ──
// 공격 비트 = 그 판정을 그대로 굴린다(등급 effects·기록 그대로) + 등급 gain을 상대 게이지에.
// 반격 비트 = fight.reply 판정(회피 등)을 굴린다 — 주인공 피해는 그 판정의 등급 effects가 낸다
// ("숫자는 시스템"; 보조가 피해를 지어낼 자리가 없다). 결착은 게이지가 찼을 때(win) 또는
// lose.when이 참일 때(주인공 붕괴)만 — 그 밖엔 마지막 줄이 "여기서 멈춰라"다.
// 굴림 순서가 먼저, 개시 비트 뽑기가 나중이다 — 유저 입력 길이(맡김 여부)가 눈금을 흔들지 않는다.
const FIGHT_CIRCLED = ['①', '②', '③', '④', '⑤', '⑥'];
function rollFightRound(schema, state, check, rng, changeLog, userText) {
  const cfg = check.fight;
  const K = fightMod.FIGHT_KEYS;
  const v = state.vars;
  fightMod.ensureFightKeys(state);
  // 개전 — 게이지 크기·상대 라벨은 첫 라운드에 굳는다 (도중에 상대 등급이 바뀌어도 게이지는 그대로)
  if (!fightMod.fightActive(v) || v[K.check] !== check.id) {
    const lookup0 = makeLookup(schema, v);
    let max = NaN;
    try { max = Number(typeof cfg.gauge === 'number' ? cfg.gauge : evaluate(String(cfg.gauge), lookup0, null)); }
    catch { /* 검증에서 걸러지지만 방어 */ }
    if (!isFinite(max) || max < 1) max = 100;
    let foe = '상대';
    if (typeof cfg.foe === 'string' && cfg.foe.trim()) {
      try { foe = String(renderTemplate(cfg.foe, lookup0)).trim() || '상대'; } catch { /* 방어 */ }
    }
    v[K.max] = Math.round(max); v[K.gauge] = 0; v[K.round] = 0; v[K.foe] = foe; v[K.check] = check.id; v[K.edge] = 0; v[K.guard] = 0;
    changeLog.push({ id: '교전', from: null, to: `개전 — ${foe} (게이지 ${v[K.max]})`, source: `fight:${check.id}` });
  }
  v[K.round] += 1;
  v[K.idle] = 0;
  // 수 유형 (v1.15.0, core/fight.js 머리말) — 유저 글의 낱말로 주인공의 수를 읽는다. 짧은 글(맡김)에 낱말이 없으면 시스템이 뽑고,
  // 긴 글에 없으면 '자유 수'(글대로 쓰되 먹힘만 굴림). 전엔 무조건 "공격 → 반격"이라 턴제처럼 주고받는 그림이 고정됐다.
  const delegated = String(userText ?? '').trim().length < fightMod.FIGHT_SHORT_INPUT;
  let myMove = fightMod.classifyMove(cfg, userText);
  if (!myMove) myMove = delegated ? fightMod.pickWeighted(fightMod.DELEGATE_MOVES, rng) : 'free';
  const adv = fightMod.advantageOf(check);
  const edge = (Number(v[K.edge]) || 0) > 0;      // 지난 견제가 준 이점 — 다음 공격·기술·자유 수에 한 번
  const foeGuard = (Number(v[K.guard]) || 0) > 0; // 상대가 지난 라운드에 자세를 잡았다 — 이번 공격 반감
  const before = v[K.gauge];
  const replyCheck = typeof cfg.reply === 'string' ? (schema.checks || []).find((c) => c.id === cfg.reply) : null;
  // 주인공 비트 — 수비는 공격을 굴리지 않는다 (상대가 들어올 때 반응 판정만)
  let atk = null, atkRec = null, gain = 0;
  const useEdge = edge && myMove !== 'probe' && myMove !== 'guard';
  if (myMove !== 'guard') {
    atk = rollCheck(schema, state, useEdge ? fightMod.withMod(check, adv) : check, rng, changeLog);
    if (!atk) return null;
    atkRec = state.meta.lastCheck;
    const grade = (check.grades || []).find((g) => g.label === atk.grade);
    const raw = Math.max(0, Number(grade?.gain) || 0);
    gain = myMove === 'skill' ? Math.round(raw * 1.5) : myMove === 'probe' ? (raw > 0 ? Math.max(1, Math.round(raw * 0.5)) : 0) : raw;
    if (foeGuard && gain > 0) gain = Math.max(1, Math.round(gain * 0.5));
    v[K.gauge] = Math.min(v[K.max], before + gain);
  }
  if (useEdge) v[K.edge] = 0;
  v[K.guard] = 0;
  if (myMove === 'probe' && gain > 0) v[K.edge] = 1;
  const won = v[K.gauge] >= v[K.max];
  // 상대 비트 — 시스템이 판세를 보고 가중치로 뽑는다 (리롤 안정·진단 가능). 상대가 아직 서 있을 때만
  let foeMove = null, rep = null, repRec = null, repDelta = 0;
  if (!won) {
    foeMove = fightMod.pickFoeMove(cfg, { round: v[K.round], ratio: v[K.max] > 0 ? v[K.gauge] / v[K.max] : 0, myMove,
      skillFailed: myMove === 'skill' && gain === 0, bigHit: gain > 0 && gain >= v[K.max] * 0.25 }, rng);
    if ((foeMove === 'attack' || foeMove === 'press') && replyCheck) {
      repDelta = (myMove === 'guard' ? adv : 0) - (foeMove === 'press' ? adv : 0);
      rep = rollCheck(schema, state, fightMod.withMod(replyCheck, repDelta), rng, changeLog);
      repRec = rep ? state.meta.lastCheck : null;
    }
    if (foeMove === 'guard') v[K.guard] = 1;
  }
  // 주인공 붕괴 — 상대 공격 효과(피해)까지 적용된 뒤에 본다
  let lost = false;
  if (cfg.lose && typeof cfg.lose.when === 'string') {
    try { lost = truthy(evaluate(cfg.lose.when, makeLookup(schema, v), null)); } catch { /* 방어 */ }
  }
  const round = v[K.round], max = v[K.max], gauge = v[K.gauge], foe = v[K.foe];
  const done = won || lost;
  // 마지막 판정 기록 = 공격 굴림(없으면 반응 굴림) + 교전 요약 ({lastcheck}·변화 로그가 읽는다)
  const base = atkRec || repRec || { id: check.id, label: check.label ?? check.id, roll: null, mod: null, total: null, vs: null, grade: null, summary: '굴림 없음', turn: state.meta.turn };
  state.meta.lastCheck = { ...base, summary: base.summary + (rep && atkRec ? ` · 상대 공격: ${rep.grade ?? '?'}` : ''),
    fight: { round, gauge, max, foe, gain, move: myMove, foeMove, reply: rep ? rep.grade : null, won, lost } };
  // 시트
  const lines = [];
  lines.push(`[전투 안무 — ${round}라운드 · 상대: ${foe} · 누적 ${before}→${gauge}/${max}`
    + `${won ? ' → 결착' : lost ? ' → 주인공 붕괴' : ' → 아직 선다'}]`);
  lines.push(typeof cfg.rule === 'string' && cfg.rule.trim() ? cfg.rule : fightMod.DEFAULT_FIGHT_RULE);
  let n = 0;
  const beat = (str) => lines.push(`${FIGHT_CIRCLED[Math.min(n++, FIGHT_CIRCLED.length - 1)]} ${str}`);
  if (delegated) {
    const pool = Array.isArray(cfg.flavor) && cfg.flavor.length ? cfg.flavor : fightMod.DEFAULT_FIGHT_FLAVOR;
    beat(`개시 — ${pool[Math.floor(rng() * pool.length) % pool.length]}`);
  }
  // 눈금만 괄호에 — 요약의 "→ 등급" 꼬리는 비트 머리에 이미 있다 (같은 말 두 번 금지)
  const dice = (rec) => String(rec.summary).replace(/\s*→[^→]*$/, '');
  const ML = fightMod.MOVE_LABEL[myMove] || myMove;
  if (myMove === 'guard') {
    beat(`주인공 — 수비: 받아칠 자세, 이번엔 공격이 없다 (굴림 없음${replyCheck ? ` — 상대가 들어오면 ${replyCheck.label ?? replyCheck.id}에 이점 +${adv}` : ''})`);
  } else {
    const asIs = delegated ? '' : ': 유저가 쓴 수를 그대로 쓰되, 얼마나 먹혔는지는 이 결과다';
    const head = `주인공 — ${ML}: ${atk.grade ?? '판정'} (${dice(atkRec)}${useEdge ? `, 견제 이점 +${adv}` : ''})${asIs}`;
    const tail = gain
      ? ` · 상대 누적 +${gain}${myMove === 'skill' ? ' (기술 ×1.5)' : myMove === 'probe' ? ' (견제 ×0.5) · 다음 공격에 이점' : ''}${foeGuard ? ' (상대가 자세를 잡고 있어 반감)' : ''}`
      : myMove === 'skill' ? ' — 먹히지 않았고 빈틈이 생겼다' : myMove === 'probe' ? ' — 틈을 못 찾았다' : ' · 상대에겐 먹히지 않았다';
    beat(head + tail + (atk.inject ? ` — ${atk.inject}` : ''));
  }
  if (foeMove) {
    const FL = fightMod.FOE_LABEL[foeMove] || foeMove;
    if (foeMove === 'attack' || foeMove === 'press') {
      const lead = foeMove === 'press' ? '연이어 들어온다' : '들어온다';
      if (rep) {
        const note = repDelta > 0 ? `, 수비 이점 +${repDelta}` : repDelta < 0 ? `, 불리 ${repDelta}` : '';
        beat(`상대 — ${FL}: ${lead} — ${replyCheck.label ?? replyCheck.id} ${rep.grade ?? '판정'} (${dice(repRec)}${note})${rep.inject ? ` — ${rep.inject}` : ''}`);
      } else beat(`상대 — ${FL}: ${lead} (판정 없음 — 받아내거나 맞는 쪽은 서사가 정하되 치명상은 아니다)`);
    } else if (foeMove === 'guard') beat('상대 — 수세: 물러서며 자세를 잡는다 (다음 라운드 주인공의 공격은 덜 먹힌다)');
    else beat('상대 — 탐색: 거리를 재며 틈을 본다 (이번 라운드 공방 없음)');
  }
  if (won) beat(fightMod.DEFAULT_FIGHT_WIN + (cfg.win?.inject ? ` ${cfg.win.inject}` : ''));
  else if (lost) beat(fightMod.DEFAULT_FIGHT_LOSE + (cfg.lose?.inject ? ` ${cfg.lose.inject}` : ''));
  else beat(fightMod.DEFAULT_FIGHT_ROUND_END);
  if (won && Array.isArray(cfg.win?.effects) && cfg.win.effects.length)
    applySets(schema, state, cfg.win.effects, rng, changeLog, `fight:${check.id}:win`);
  if (done) {
    changeLog.push({ id: '교전', from: null,
      to: won ? `결착 — ${foe} 전투 불능 (${round}라운드)` : `결착 — 주인공 붕괴 (${round}라운드)`, source: `fight:${check.id}` });
    fightMod.clearFight(state);
  }
  return { lines, done, won, lost, round, gauge, max, move: myMove, foeMove };
}

// ── ① 전송 단계 (beforeRequest) ──────────────────────────────
// 반환: { state, promptBlock, consumedActions, changeLog }

/**
 * 이번 전송에 막간(주인공 부재) 액션이 발동했는가 (v1.5.0).
 * armed가 아니라 **firedThisSend**를 본다 — oneshot은 sendPhase에서 무장이 풀리므로
 * armed만 보면 "한 장면만 막간"이 프롬프트를 못 받는다 (hold는 둘 다 참).
 * 어댑터도 이걸 보고 페르소나 칸을 걷어낸다 — 판정 기준을 한 군데 둔다.
 */
function offstageFired(schema, state) {
  const fired = state?.meta?.firedThisSend;
  if (!fired) return false;
  return (schema?.actions || []).some((a) => a && a.offstage === true && fired[a.id]);
}

/**
 * 체크포인트 처리 (v1.11.0) — applySets가 세운 줄(meta.cpQueue)을 순서대로. 되감겼으면 안내 한 줄을 돌려준다.
 * 원장에는 칸 이름만 — 수십 개 변수가 한꺼번에 바뀐 것을 줄마다 적지 않는다 (하이라이트 카드·보조 원장이 한 줄로 본다).
 */
function flushCheckpoints(schema, state, changeLog) {
  if (!state.meta.cpQueue?.length) return [];
  const secIds = new Set((secretMod.secretsConfig(schema) || []).map((s) => secretMod.secKey(s.id)));
  const r = cpMod.flush(schema, state, (k) => secIds.has(k));
  for (const slot of r.saved) changeLog.push({ id: '체크포인트', from: null, to: `저장 (${slot})`, source: `checkpoint:${slot}` });
  for (const slot of r.missing) changeLog.push({ id: '체크포인트', from: null, to: `되감기 실패 — 저장된 칸 없음 (${slot})`, source: `checkpoint:${slot}` });
  if (!r.loaded) return [];
  reconcileState(schema, state); // 저장 뒤에 스키마에 생긴 변수는 init으로 (옛 칸이 새 스키마를 만났을 때)
  const back = state.meta.turn - (Number(r.loaded.turn) || 0);
  changeLog.push({ id: '체크포인트', from: null, to: `되감기 (${r.loaded.slot}) — ${back}턴 전으로`, source: `checkpoint:${r.loaded.slot}` });
  const cfg = cpMod.checkpointConfig(schema);
  const text = cfg.notify.trim() ? cfg.notify : cpMod.DEFAULT_LOAD_NOTIFY;
  return [renderTemplate(text, makeLookup(schema, state.vars))];
}

/** 명령 줄이 남긴 확인 글 "(시스템: …)"을 뺀 유저의 말 (v1.59.0) — 전투의 "짧게 말했으면 맡긴 것"과 본문으로 고르기가 그 글까지 유저 말로 셌다 */
const spokenText = (t) => String(t ?? '').split('\n').filter((l) => !/^\(시스템: .*\)$/.test(l.trim())).join('\n').trim();

/** 식이 지금 시각을 읽나 — hour · minute · clock과, 그것을 읽는 파생까지. "다음 아침 7시까지" 꼴을 알아본다 (v1.59.0) */
function readsClock(schema, expr, seen = new Set()) {
  let names; try { names = referencedVars(String(expr ?? '')); } catch { return false; }
  return names.some((n) => {
    if (['hour', 'minute', 'clock', EPOCH_KEY].includes(n)) return true;
    const d = seen.has(n) ? null : (schema.derived || []).find((x) => x.id === n);
    return d ? readsClock(schema, d.expr, seen.add(n)) : false;
  });
}

// 시간 우편함(skip_day · skip_min)을 비우고 그 몫을 돌려준다 / 도로 넣는다 — 늦게 온 답이 사건의 몫과 섞이지 않게 (v1.59.0)
function takeSkips(schema, state) {
  const got = { [SKIP_DAY]: 0, [SKIP_MIN]: 0 };
  if (timeConfig(schema)) for (const k of [SKIP_DAY, SKIP_MIN]) if (state.vars[k]) { got[k] = Math.max(0, Number(state.vars[k]) || 0); state.vars[k] = 0; }
  return got;
}
function giveSkips(state, got) {
  for (const k of [SKIP_DAY, SKIP_MIN]) if (got[k]) state.vars[k] = (Number(state.vars[k]) || 0) + got[k];
}

// userText (v1.6.0): 이번 전송의 유저 입력 원문 — 전투 안무의 맡김/내 수 판단에만 쓴다 (굴림엔 무관)
// seenSheets (v1.27.0): 이번 프롬프트에 실린 시트 이름들 — 어댑터가 마커에서 모아 넘긴다(send 상태에 실려 리롤에도 같다)
function sendPhase(schema, prevState, { rng, userText = '', seenSheets = null } = {}) {
  userText = spokenText(userText);
  const state = reconcileState(schema, clone(prevState));
  // ⏩ 빨리 가기 (v1.28.0) — "새로 참이 되는 사건"의 기준은 들어온 상태(직전 출력 단계가 본 것). 1단계 버튼이 날을 넘기기 전에 적는다
  const ffEntryTruth = state.meta.ff ? eventTruth(schema, state) : null;
  if (seenSheets) sheetMod.noteSeen(state, seenSheets, state.meta.turn);
  achMod.beginAch(state);   // 업적 (v1.63.0) — 앞 글에 뜬 것을 걷고, 화면에서 이룬 것을 이번 글로
  paperMod.beginPapers(schema, state);
  const changeLog = [];
  const injects = [];
  const consumedActions = [];
  let fightRoundFired = false;
  const handLines = takeHands(schema, state);            // 패널에서 손댄 값 — 아래 원장에 싣는다 (v1.59.0)
  // ── 이번 전송에 흐를 시간 (v1.59.0) ──
  // 효과는 거의 다 "skip_min = 120"처럼 덮어쓰는 꼴이라, 지난 응답의 사건이 굳혀 둔 몫(🌙로 아침까지 560분)이나 같이 누른 앞 액션의 몫이 지워져
  // 아침이 됐어야 할 시계가 한밤에 남았다. 몫마다 덜어 내어 합친다:
  //   길이로 적은 것(120분)은 더하고, 시각을 향해 가는 것("다음 아침 7시까지" — 식이 hour · minute을 읽는다)은 늦은 쪽에 맞춘다.
  //   밤에 쓰러져 아침 8시까지 간 뒤 [하루를 마친다]를 누른 사람은 그 아침을 바란 것이지, 하루를 더 건너뛰려던 것이 아니다.
  // 시계는 1.5에서 한 번에 옮긴다 — 그때까지 조건과 식은 유저가 보고 누른 시계를 읽는다.
  const tcfgS = timeConfig(schema), minutes = (s) => s[SKIP_DAY] * MIN_PER_DAY + s[SKIP_MIN], fixedBy = [];
  let owed = tcfgS ? minutes(takeSkips(schema, state)) : 0;
  const bankTime = (effects, action = null) => {
    if (!tcfgS) return;
    // 시간 고정표 — 액션 항목 (v1.9.11): 효과가 적은 skip_min을 덮거나(set) 더한다(add).
    // time.byAction (v1.54.0): 효과가 시간을 정한 액션이면 그것도 고정이다 — 가기(30분)를 누른 전송에서 보조가 길 위의 시간을 또 세어 시계가 두 번 갔다.
    //   날짜는 액션이 정했을 때만 닫는다("사흘 뒤"는 유저 말)
    const setPin = action ? applyTimePins(schema, state, tcfgS.pins.filter((p) => p.action === action.id), changeLog, 'timePin') : null;
    const got = takeSkips(schema, state), min = minutes(got), own = (effects || []).filter((x) => x && (x.set === SKIP_MIN || x.set === SKIP_DAY));
    if (setPin) fixedBy.push({ min: setPin.min, label: setPin.label || setPin.action });
    else if (action && tcfgS.byAction && min > 0 && own.length) fixedBy.push({ min, label: action.label || action.id, day: got[SKIP_DAY] > 0 });
    owed = !setPin && own.some((x) => readsClock(schema, x.expr)) ? Math.max(owed, min) : owed + min;
  };
  // 프롬프트가 연 집합(meta.auxOpen)은 응답 단계가 새로 기록한다 (v1.14.6) — 전송 상태에는 없어야 소급 적용이
  // 지난 응답의 집합을 잘못 쓰지 않고, 집합이 없을 땐 적용 시점 판정(갈림길 동결 등)으로 돌아간다
  delete state.meta.auxOpen;
  delete state.meta.auxMiss;   // 보조가 답하지 못한 응답의 표식 (v1.58.0) — 그 응답의 것이다
  delete state.meta.timeFixed;

  // 1. 무장 액션 effects (결정적) + inject 수집
  // firedThisSend: whenArmed 게이트의 기준. oneshot은 여기서 무장이 풀리므로 armed만으로는
  // 같은 사이클의 output(즉시·지연·브리지 소급 모두)에서 "방금 발동했다"를 알 수 없다.
  // 다음 sendPhase에서 통째로 리셋 → 리롤은 pre 스냅샷에서 재계산되므로 안전.
  state.meta.firedThisSend = {};
  delete state.meta.ffRan;     // ⏩ 빨리 가기 결과는 그 전송의 것 (v1.28.0) — 1.6이 다시 적는다
  state.meta.suggestions = []; // 다음 행동 제안은 이번 입력으로 소비됐다 — 보조 AI가 새로 채운다

  // 0.5 갈림길 집행 — /선택은 명령 시점에 기록만 하고(pendingChoicePick) 여기서 집행한다.
  // 효과식엔 rand가 올 수 있고 변화 로그·시드 rng가 필요한데, 그건 전송 단계의 것들이라서다.
  // 리롤은 pre 스냅샷(기록 포함)에서 재계산되므로 같은 결과가 나온다.
  // 강제 갈림길 (v1.8.0 strict): 고르지 않고 보냈으면 시스템이 정한다 — 'last'는 열린 것 중 맨 끝(최악 규약),
  // 'random'은 열린 것 중 무작위(시드 rng라 리롤에 안정). 유저 글은 어댑터가 대체문으로 바꾼다 (userTextOverride).
  // 보조가 쓴 갈림길(liveChoices)도 같은 길 — pendingChoiceEvent가 합성해 준다.
  const checkById = Object.fromEntries((schema.checks || []).map((c) => [c.id, c]));
  let forcedChoice = null;
  let typedChoiceOut = null;
  if (state.meta.pendingChoice) {
    const ev = pendingChoiceEvent(schema, state);
    if (!ev) { state.meta.pendingChoice = null; state.meta.pendingChoicePick = null; } // 스키마에서 사라진 갈림길 — 방어
    else {
      let idx = state.meta.pendingChoicePick;
      // 예약해 둔 선택이 그새 잠겼으면(같은 글의 /명령이 조건 변수를 바꿈 등) 안 고른 것으로 — 본문 일치 경로와 같은 기준 (v1.14.5)
      if (idx != null && !(ev.choices[idx] && choiceOpen(schema, state.vars, ev.choices[idx]))) {
        injects.push(`[선택] 예약했던 항목이 잠겨 무효 — ${String(ev.choices[idx]?.label ?? idx)}`);
        idx = null; state.meta.pendingChoicePick = null;
      }
      // 본문으로 고르기 (v1.9.4): 예약이 없고 이번 유저 글이 열린 항목 그대로(번호·'N. 라벨'·라벨)면 그걸 고른 것으로.
      // 리수는 클릭이 입력창을 못 채워 라벨을 복사해 보내는 습관이 있다 (실기) — 강제 갈림길에서 그 글이 "안 고른 것"으로
      // 최악에 떠밀리면 안 된다. 완전일치만 — 잠긴 항목·덧붙인 말은 안 받는다 (그건 여전히 안 고른 것). 리롤은 같은 글이라 같은 결정.
      let typedChoice = null;
      if (idx == null && userText) {
        const ti = choiceMod.matchTypedChoice(ev, userText);
        if (ti != null && choiceOpen(schema, state.vars, ev.choices[ti])) {
          idx = ti; typedChoice = { idx: ti, label: String(ev.choices[ti].label ?? '') }; typedChoiceOut = typedChoice;
          changeLog.push({ id: '갈림길', from: null, to: `본문으로 선택 — ${typedChoice.label}`, source: `choice:${ev.id}` });
        }
      }
      const mode = choiceMod.strictMode(ev.strict);
      if (idx == null && mode) {
        const open = ev.choices.map((c, i) => i).filter((i) => choiceOpen(schema, state.vars, ev.choices[i]));
        if (open.length) {
          idx = mode === 'random' ? open[Math.floor(rng() * open.length) % open.length] : choiceMod.fallbackIndex(ev, open); // v1.13.0 worst 태그 우선
          forcedChoice = { idx, label: String(ev.choices[idx].label ?? ''), mode };
          changeLog.push({ id: '갈림길', from: null, to: `시스템 결정 — ${forcedChoice.label}`, source: `choice:${ev.id}` });
        } else {
          injects.push('[선택] 선택의 순간이 지나갔다 — 고를 수 있는 항목이 없었다.');
          state.meta.pendingChoice = null; state.meta.pendingChoicePick = null;
        }
      }
      if (idx != null && state.meta.pendingChoice) {
        const c = ev.choices[idx];
        if (c) {
          // 판정 달린 선택지 (v1.8.0) — 액션과 같은 순서: 굴림 먼저(굴림식이 소모성 변수를 읽는다), 선택지 효과 나중
          let checkResult = null;
          if (c.check && checkById[c.check]) checkResult = rollCheck(schema, state, checkById[c.check], rng, changeLog);
          applySets(schema, state, c.effects, rng, changeLog, `choice:${ev.id}`);
          bankTime(c.effects);
          injects.push(forcedChoice ? `[선택] ${c.label} (유저가 고르지 않아 시스템이 정했다)` : `[선택] ${c.label}`);
          if (c.inject) injects.push(c.inject);
          if (checkResult) {
            injects.push(checkResult.line);
            if (checkResult.inject) injects.push(checkResult.inject);
          }
        }
        state.meta.pendingChoice = null;
        state.meta.pendingChoicePick = null;
      }
    }
  }

  // 0.7 보조 갈림길 부탁 추첨 (v1.8.0) — 이번 응답 뒤 보조에게 선택지를 쓰게 할지. 깃발만 (meta.liveAsk).
  // 세션 0(최초설정)엔 안 한다 — 첫 장면도 아직인데 선택지부터 내밀 수는 없다.
  if (!isSetupPending(schema, state)) choiceMod.rollAsk(schema, state, rng, makeLookup);

  for (const action of schema.actions || []) try {
    if (!state.meta.armed[action.id]) continue;
    if (action.when && !truthy(evaluate(action.when, makeLookup(schema, state.vars), null))) {
      // oneshot은 그 턴에 무장을 푼다 (v1.14.12) — 전엔 무장이 남아 몇 턴 뒤 조건이 맞는 순간 유저가 잊은 액션이 터졌다.
      // hold는 상태라 둔다(조건이 돌아오면 다시 효과를 낸다). 원장에 남겨 패널 로그·보조 원장이 "취소"를 본다.
      if ((action.mode || 'oneshot') === 'oneshot') {
        delete state.meta.armed[action.id];
        changeLog.push({ id: '액션', from: null, to: `${action.label || action.id} 취소 — 조건 미충족`, source: `action:${action.id}` });
      }
      continue;
    }
    // 끼어들기 (v1.68.0, actions[].detours) — 하루를 마치려는데 누가 문을 두드린다. 그 일이 대신 오고, 이 액션은 풀린다. 안 한 것이라 쿨다운도 하루 닫기도 안 친다 — 다시 누르면 된다
    const turn = detourOf(schema, state, action);
    if (turn) {
      delete state.meta.armed[action.id];
      applySets(schema, state, turn.effects, rng, changeLog, `detour:${action.id}`);
      bankTime(turn.effects);
      if (turn.inject) injects.push(String(renderTemplate(turn.inject, makeLookup(schema, state.vars))).trim());
      continue;
    }
    // 판정 달린 액션: 먼저 굴린다 — 굴림식이 이점(adv) 같은 소모성 변수를 읽기 때문이다.
    // 순서: 굴림+등급 효과 → 액션 자체 효과. "이점 끄기" 같은 정리는 액션 effects에 둔다.
    let checkResult = null;
    let fightRound = null;
    if (action.check && checkById[action.check]) {
      const chk = checkById[action.check];
      // 전투 안무 (v1.6.0) — fight 달린 판정은 라운드 하나를 굴려 시트로 낸다 ([판정] 줄·규칙 줄 대신)
      if (chk.fight && typeof chk.fight === 'object') {
        fightRound = rollFightRound(schema, state, chk, rng, changeLog, userText);
        if (fightRound) fightRoundFired = true;
      } else {
        checkResult = rollCheck(schema, state, chk, rng, changeLog);
      }
    }
    const was = paperMod.wantsPaper(schema, state, action.id) ? { ...state.vars } : null;   // 결과 종이 (v1.64.0)
    applySets(schema, state, action.effects, rng, changeLog, `action:${action.id}`);
    if (was) paperMod.firePapers(schema, state, action.id, was, 'send');
    bankTime(action.effects, action);
    if (action.inject) injects.push(action.inject);
    if (checkResult) {
      injects.push(checkResult.line);
      if (checkResult.inject) injects.push(checkResult.inject);
    }
    if (fightRound) injects.push(...fightRound.lines);
    // 이탈 (v1.6.0) — fightEnd 액션은 열린 교전을 닫는다. 판정이 달렸으면 [판정] 줄이 위에 이미 실렸다
    // v1.9.5: fightEnd가 문자열이면 그 줄이 기본 이탈 안내("이탈했다 — 위 판정을 따르라")를 대신한다 — 판정 없이
    // 교전만 닫는 "종료" 버튼용 (실기: 서사가 결착을 앞서 써서 게이지가 안 찬 채 교전 중이 남는다)
    const fightEndLine = typeof action.fightEnd === 'string' && action.fightEnd.trim() ? action.fightEnd.trim() : null;
    if ((action.fightEnd === true || fightEndLine) && fightMod.fightActive(state.vars)) {
      fightMod.clearFight(state);
      injects.push(fightEndLine || fightMod.DEFAULT_FIGHT_LEAVE);
      changeLog.push({ id: '교전', from: null, to: fightEndLine ? '종료' : '이탈', source: `fight:${action.id}` });
    }
    consumedActions.push(action.id);
    state.meta.firedThisSend[action.id] = true;
    if ((action.mode || 'oneshot') === 'oneshot') {
      delete state.meta.armed[action.id];
      state.meta.actionLastUsed[action.id] = state.meta.turn;
    }
  } catch (e) { failLine(state, `액션 ${action.label || action.id}`, e); if ((action.mode || 'oneshot') === 'oneshot') delete state.meta.armed[action.id]; }

  // 1.3 체크포인트 (v1.11.0) — 선택지·액션이 세운 저장·되감기를 지금 처리한다. 되감겼으면 이번 프롬프트가 되감긴 상태로
  // 나가고, 안내는 이번 턴 서사에 (고른 그 턴에 "눈을 뜨면 그 아침"을 쓴다). 시간 소비(1.5)보다 먼저 — 되감긴 날짜 위에 진행을 얹는다.
  for (const line of flushCheckpoints(schema, state, changeLog)) injects.push(line);
  // 동적 시트 (v1.27.0) — 전송 단계 되감기면 이번 응답은 되감은 뒤 쓰이는 새 시간선의 첫 장면이다. 세션이 cut을 그 앞(유저 글 자리)에 둔다
  if (state.sheets && state.sheets.cutPending === true) state.sheets.cutPending = 'send';

  // 1.4 이번에 시간을 정한 것들을 깃발(meta.timePin)로 — 서면 응답 단계가 보조의 추정을 버리고(5.45), 보조 프롬프트도 "시간은 시스템이 굳혔다"고 말한다
  state.meta.timePin = fixedBy.length ? { min: fixedBy.reduce((sum, x) => sum + x.min, 0), label: fixedBy.map((x) => x.label).join(' · '), ...(fixedBy.some((x) => x.day) ? { day: true } : {}) } : null;

  // 1.5 시간 진행 소비 — 액션(🌙 하루를 마친다 등)이 굳힌 진행량을 지금 반영해야
  // 아래 상태 블록의 날짜가 새 날로 나가고, AI가 이튿날 장면을 쓴다. 되감기(1.3) 뒤라 되감긴 날짜 위에 얹는다
  if (tcfgS && owed > 0) {
    const days = schema.vars.some((v) => v.id === SKIP_DAY) ? Math.floor(owed / MIN_PER_DAY) : 0;
    giveSkips(state, { [SKIP_DAY]: days, [SKIP_MIN]: owed - days * MIN_PER_DAY });
  }
  consumeTimeSkips(schema, state, changeLog);

  // 1.6 ⏩ 빨리 가기 (v1.28.0 주간 일정) — 걸려 있으면 정산날까지 남은 날을 하루씩, 그날 일정으로 하루 닫기 액션을 돌린다.
  // 1단계(버튼 경로)와 같은 일을 날마다 — 정산은 그 액션 한 벌. 버튼이 이미 오늘을 닫았으면 요일로 세므로 그다음 날부터다.
  // 전송 단계라 리롤은 pre 스냅샷에서 같은 rng로 같은 결과. 결과는 meta.ffRan (응답 단계가 보조의 시간 입력을 버린다)
  // 쉬는 전송 (최종 검토) — 갈림길이 걸려 있으면 고를 때까지, 사건 날에서 선 다음 전송에 소식이 와 있으면 그 한 번(설계 §5.3 "그 턴을 사건에 내주고":
  // 사건은 출력 단계가 터뜨려 다음 전송에 실린다 — 그 전송에서 반복이 돌면 사건이 몰아 쓰기 속에 묻혔다). 걸린 채 다음 입력에 이어 간다
  const ffMarks = [];   // 반복이 닫은 날마다의 변화 로그 구간 — 보조 원장이 날마다 한 줄로 싣는다(정산 사이의 날이 빠지지 않게)
  if (state.meta.ff) {
    const held = !!state.meta.ff.hold;
    if (held) delete state.meta.ff.hold;
    const rest = !!state.meta.pendingChoice || (held && state.meta.pendingNotifies.length > 0);
    // perTurn(1턴 = 1일) 봇 — 빨리 가기가 걸려 있는 동안 날짜는 빨리 가기가 넘긴다(출력 단계의 턴 틱은 쉰다, 5.5).
    // 1단계 [하루 마감] 버튼이 오늘을 닫았으면 그 하루치 틱을 여기서 낸다 — 안 내면 반복(또는 다음 전송)이 같은 날을 또 닫는다
    let owed = 0;
    const dcP = timeConfig(schema)?.advance === 'perTurn' ? dayCloseAction(schema) : null;
    if (dcP && state.meta.firedThisSend[dcP.id]) { consumeTimeSkips(schema, state, changeLog, { perTurnTick: true }); owed = 1; }
    if (!rest) {
      const ran = runFastForward(schema, state, rng, changeLog, injects, { entryTruth: ffEntryTruth, ticks: owed, marks: ffMarks });
      state.meta.ffRan = ran;
    }
  }

  // 1.7 교전 방치 판정 (v1.14.6 — 3.93에서 앞당김) — 상태 블록·지시문이 fight_on을 읽기 **전에** 정리한다. 전엔 지시문이
  // "교전 중"을 보고 난 뒤에 정리돼 같은 프롬프트에 "교전 중" 지시문과 "흐지부지 끝났다"가 같이 실렸다. 줄은 3.93 자리에 싣는다.
  let fightIdle = null;
  if (fightMod.fightActive(state.vars) && !fightRoundFired) {
    const K = fightMod.FIGHT_KEYS;
    const fchk = (schema.checks || []).find((c) => c.id === state.vars[K.check]);
    const idleMax = Number.isInteger(fchk?.fight?.idleTurns) ? fchk.fight.idleTurns : fightMod.FIGHT_IDLE_DEFAULT;
    state.vars[K.idle] = (Number(state.vars[K.idle]) || 0) + 1;
    if (state.vars[K.idle] >= idleMax) {
      fightMod.clearFight(state);
      changeLog.push({ id: '교전', from: null, to: '방치 정리', source: 'fight:idle' });
      fightIdle = { end: true };
    } else {
      fightIdle = { hold: typeof fchk?.fight?.hold === 'string' && fchk.fight.hold.trim() ? fchk.fight.hold : fightMod.DEFAULT_FIGHT_HOLD };
    }
  }

  // 1.8 업적 (v1.63.0) — 액션 · 하루 마감이 바꾼 값으로. 이번 답의 첫 쪽에 뜬다
  earn(schema, state, 'send', changeLog);
  const feat = achMod.takeTell(state);

  // 2. 직전 턴 이벤트 통지 합류
  // 즉시 액션이 남긴 [한 일]은 이벤트가 아니다 — 한 줄로 모아 액션 글 자리에 싣는다 (v1.31.0)
  const waiting = state.meta.pendingNotifies.splice(0);
  delete state.meta.did;
  const deeds = waiting.filter((n) => String(n).startsWith(DEED)), notifies = deeds.length ? waiting.filter((n) => !deeds.includes(n)) : waiting;
  if (deeds.length) injects.unshift(`[한 일] 유저가 이번 입력 전에 화면에서 처리했다 — ${deeds.map((n) => n.slice(DEED.length)).join(' / ')}`);

  // 3. 상태 블록 렌더
  const lookup = makeLookup(schema, state.vars);
  // 목록 항목의 기한을 남은 일수로 환산해 내보낸다 (v1.7.1) — 모델은 '@455'로 며칠 남았는지 못 읽는다
  const dueNow = dueClock(schema, state);
  const rt = (t) => renderTemplate(t, lookup, null, undefined, dueNow);
  const ps = schema.promptState || {};
  const lines = [];
  if (ps.template) lines.push(rt(ps.template));
  const showEvents = ps.includeEvents !== false && notifies.length > 0;
  if (showEvents) {
    // 이벤트가 굴린 판정 결과([판정] 줄)는 통지로 실려 오지만 이벤트가 아니다 — 태그를 겹치지 않는다
    for (const n of notifies) lines.push(String(n).startsWith('[판정]') ? n : `[이벤트] ${n}`);
    // 충돌 해소 규칙은 이벤트가 실제로 있는 턴에만 붙인다 (없는 턴에 넣어봐야 토큰 낭비 + 헛된 편향)
    if (ps.eventPriority !== false) {
      lines.push(rt(typeof ps.eventPriority === 'string' && ps.eventPriority.trim()
        ? ps.eventPriority : DEFAULT_EVENT_PRIORITY));
    }
  }
  for (const inj of injects) lines.push(inj);
  if (feat) lines.push(feat);   // 큰일을 이뤘다 — 인물이 알아챈다
  if (state.papers?.ask?.length) lines.push(paperMod.askLetters(state));   // 손편지 (v1.73.0) — 이번 답에 쓰게 한다
  if (state.bonds && !isSetupPending(schema, state)) for (const l of [state.meta.ffRan?.days > 0 ? '' : bondMod.beginScene(schema, state, rt), bondMod.tieLines(schema, state, rt, lookup)]) if (l) lines.push(l);   // 관계 단계 (v1.67.0) — 둘만의 장면 · 지금 사이. ⏩로 며칠을 넘긴 답에서는 걸어 둔 채 다음 답으로 미룬다

  // 3.3 강제 갈림길 안내 (v1.8.0) — 시스템이 대신 정한 턴에만. 유저 원문은 어댑터가 대체문으로 바꾼다
  if (forcedChoice && ps.forcedChoiceGuide !== false) {
    lines.push(typeof ps.forcedChoiceGuide === 'string' && ps.forcedChoiceGuide.trim()
      ? rt(ps.forcedChoiceGuide) : DEFAULT_CHOICE_FORCED);
  }

  // 3.4 판정 규칙 줄 — [판정]이 실제로 있는 턴에만 (액션이 방금 굴렸든, 이벤트 통지로 실려 왔든).
  // includeEvents가 꺼져 통지가 안 나간 턴에는 규칙 줄도 안 붙인다 — 없는 줄에 대한 규칙이 된다.
  const hasCheckLine = injects.concat(showEvents ? notifies : []).some((s) => String(s).startsWith('[판정]'));
  if (hasCheckLine && ps.checkGuide !== false) {
    lines.push(typeof ps.checkGuide === 'string' && ps.checkGuide.trim()
      ? rt(ps.checkGuide) : DEFAULT_CHECK_GUIDE);
  }

  // 3.5 상태 지시문: 조건을 만족하는 동안 매 턴 주입 (세션 0 중에는 제외)
  const activeDirectives = [];
  if (!isSetupPending(schema, state)) {
    for (const d of schema.directives || []) {
      try {
        if (truthy(evaluate(d.when, lookup, null))) {
          lines.push(rt(d.text));
          activeDirectives.push(d.id);
        }
      } catch { /* 검증 단계에서 걸러지지만 방어 */ }
    }
  }

  // 3.5.5 시나리오 척추 (v0.90) — 현재 막의 연출 지시 + 열린 막들의 내막만 싣는다.
  // 전체 시나리오는 영영 안 실린다 — 은닉은 구조가 보장한다 (design-시나리오레이터 §3-1).
  // 지시문(3.5)과 같은 층·같은 제외 규칙 (세션 0 중에는 이야기 지시가 이르다).
  if (!isSetupPending(schema, state)) {
    const scnBlock = scenarioInjectionText(schema, state.vars, rt);
    if (scnBlock) lines.push(scnBlock);
  }

  // 3.5.6 비밀 (v1.10.0) — 열린 단계의 text + 존재 알림만. 안 열린 단계는 프롬프트 어디에도 없다.
  // 은닉은 구조가 보장한다 (design-비밀 §3). 시나리오와 같은 층·같은 제외 규칙.
  // ⚠ 보조 프롬프트(buildAuxPrompt)에는 아무것도 안 간다 — 보조는 변수만 세우면 되고 내용을 볼 이유가 없다.
  if (!isSetupPending(schema, state)) {
    const secBlock = secretMod.secretInjectionText(schema, state.vars, rt);
    if (secBlock) lines.push(secBlock);
  }

  // 3.5.7 무대 뒤 (v1.12.0) — 징후(이유 없이) + 표면화된 단계까지의 밑작업만. 시계 값·표면화 전 밑작업은 어디에도 없다.
  if (!isSetupPending(schema, state)) {
    const frBlock = frontMod.frontInjectionText(schema, state.vars, rt);
    if (frBlock) lines.push(frBlock);
  }

  // 3.5.8 징조 (v1.14.1) — 사건 게이지가 미리 뽑아 둔 다음 사건의 omen 글만. 게이지 값·사건 이름은 어디에도 없다.
  if (!isSetupPending(schema, state)) {
    const omBlock = gaugeMod.omenInjectionText(schema, state.vars, rt);
    if (omBlock) lines.push(omBlock);
  }

  // 3.6 갈림길 대기 줄 — 걸려 있는 동안 매 전송 (모델이 대신 골라 버리는 것을 막는다)
  if (state.meta.pendingChoice && pendingChoiceEvent(schema, state)) {
    lines.push(DEFAULT_CHOICE_WAIT);
  }

  // 3.7 에셋 팩 주입문 (by:'main') — 손으로 쓰던 이미지 지침 블록을 팩 선언에서 생성.
  // 닫힌 팩은 통째로 빠지므로 매 전송 다시 계산한다.
  // 세션 0(최초설정)에도 붙인다 (v1.7.11) — 설정 턴이 "설정 대화"가 아니라 첫 장면인 봇(아틀리에 "[첫 장면]")에서
  // 첫 응답에 이미지가 0장이면 모델이 그 히스토리를 모방해 그 뒤로도 0장이다(규칙 #13 콜드 스타트). 실사고:
  // "에셋 캐릭터가 대사치는데도 에셋 출력식을 하나도 출력 안 한다". 설정 대화형 봇이라도 지침이 있어 손해 볼 건 없다.
  {
    const imgBlock = mainInjectionText(schema, lookup);
    if (imgBlock) lines.push(imgBlock);
  }

  // 3.8 커뮤니티 보드 화제 한 줄 (v0.95) — 게시판 원문은 절대 안 싣는다.
  // 서사가 여론을 아는 통로는 이 한 줄뿐이다 (토큰 절약이 이 기능의 존재 이유).
  if (!isSetupPending(schema, state)) {
    const bLine = boardMod.mainLine(schema, state);
    if (bLine) lines.push(bLine);
  }

  // 3.85 의뢰판 게시 목록 (v1.7.12) — 게시판과 달리 **원문을 싣는다**. 게시가 유한(≤12)하고, 모르면 모델이 벽보마다
  // 제 의뢰를 지어 붙여 패널과 서사가 갈라진다 (아틀리에 실기). when이 닫힌 곳(의뢰판이 없는 장소)에선 빠진다.
  if (!isSetupPending(schema, state)) {
    const qLine = questMod.mainLine(schema, state, makeLookup);
    if (qLine) lines.push(qLine);
  }

  // 3.9 메신저 활성 방 (v1.2.0) — **유저가 활성화한 방 하나만** 대화 원문이 실린다.
  // 비활성 방은 순수 패널 전용 — 서사는 모른다 (유저 설계: 토큰은 고른 방만 쓴다).
  if (!isSetupPending(schema, state)) {
    const mLine = msgrMod.mainLine(schema, state);
    if (mLine) lines.push(mLine);
  }

  // 3.92 라이브 방송 (v1.42.0) — 방송 중이라는 것 · 최근 채팅 · 내가 보낸 채팅과 후원. 보낸 것은 한 번만 싣는다
  if (streamMod.streamConfig(schema) && !isSetupPending(schema, state)) {
    const sLine = streamMod.mainLine(schema, state);
    if (sLine) lines.push(sLine);
    state.stream.out = [];
  }

  // 3.921 주간 신문 (v1.74.0) — 이번 주 신문이 왔다는 것과 1면 제목. 글은 안 싣는다
  if (state.gazette && !isSetupPending(schema, state)) { const gLine = gazMod.mainLine(schema, state); if (gLine) lines.push(gLine); }

  // 3.93 교전 중 상시 줄 (v1.6.0) — 교전이 열려 있는데 이번 전송에 라운드가 안 굴려졌으면.
  // 유저가 자기 구도를 쓰는 턴이다: 게이지는 그대로, 모델이 혼자 결착을 내지 못하게 막는다.
  // ⚔ 없이 너무 오래 가면(idleTurns) 정리한다 — 상시 줄이 영영 남아 "교전 중"을 우기는 사고 방지.
  if (fightIdle) lines.push(fightIdle.end ? fightMod.DEFAULT_FIGHT_IDLE_END : rt(fightIdle.hold));

  if (isSetupPending(schema, state)) {
    lines.push(schema.setup.ai.instruction ||
      '[최초 설정 진행 중] 아직 시뮬레이션이 시작되지 않았다. 유저와 함께 시작 상황(배경, 자원, 세력 등)을 정하는 대화를 진행하라. 유저의 묘사가 충분해지면 확정된 시작 상황을 서술로 정리하라.');
  }
  // 기본 지침("수치·상태는 시스템이 관리한다")은 관리할 수치가 있을 때만 뜻이 있다.
  // 에셋만 쓰는 봇(변수 0개)에 넣으면 있지도 않은 상태창을 쓰지 말라는 지시가 된다.
  if (ps.systemGuide) lines.push(ps.systemGuide);
  else if (schema.vars.length) lines.push(DEFAULT_SYSTEM_GUIDE);

  // 3.94 그림 한 줄 더 (v1.55.0) — VN 무대는 대사 위의 태그로 인물 · 이름표 · 간격을 세운다. 목록이 길어 지시가 묻히니 생성 가까이서 다시 짚는다
  if (schema.vn?.on === true && mainInjectionText(schema, lookup)) lines.push(VN_TAG_REMINDER);

  // 3.95 막간 (v1.5.0) — 맨 끝자리다. 이번 턴의 가장 센 제약이라 생성에 제일 가까이 둔다.
  // (페르소나 칸 자체를 프롬프트에서 걷어내는 일은 어댑터 몫 — 엔진은 리수 DB를 모른다)
  if (offstageFired(schema, state) && ps.offstageGuide !== false) {
    lines.push(typeof ps.offstageGuide === 'string' && ps.offstageGuide.trim()
      ? rt(ps.offstageGuide) : DEFAULT_OFFSTAGE);
  }

  // VN 무대 — 단추가 답보다 먼저 장소나 날을 옮겼으면 그 앞을 적어 둔다 (v1.77.1)
  delete state.meta.vnFrom;
  { const left = vnMod.leftBehind(schema, prevState, state, makeLookup); if (left) state.meta.vnFrom = left; }

  // 전송 단계에서 일어난 것(무장 액션 효과·시간 소비)도 "이미 반영됨"에 이어 붙인다 —
  // 이번 턴 보조 호출은 이 뒤에 오므로, 보조가 그걸 자기 몫으로 또 세면 안 된다.
  // ⏩ 빨리 가기가 닫은 날은 날마다 한 줄로, 상한 밖에 전부 (정산 사이의 날이 하나라도 빠지면 보조가 그날 몫을 또 센다)
  recordChangeMemo(schema, state, changeLog, true, ffMarks, handLines);

  return { state, promptBlock: lines.join('\n'), consumedActions, changeLog, activeDirectives,
    offstage: offstageFired(schema, state),
    // 강제 갈림길 (v1.8.0) — 어댑터가 마지막 유저 메시지 본문을 이 글로 바꾼다 (모델은 원문을 못 본다)
    forcedChoice, userTextOverride: forcedChoice ? choiceMod.overrideText(forcedChoice) : null,
    typedChoice: typedChoiceOut }; // 본문으로 고른 갈림길 (v1.9.4) — 어댑터 로그용
}

// ── ②' 최초설정 응답 단계 — 절대값 적용, 정기 틱·이벤트 없음 ──
// values: { id: 절대값 }  (델타 아님)
function setupPhase(schema, prevState, values, reasons) {
  const state = reconcileState(schema, clone(prevState));
  const changeLog = [];
  const varById = Object.fromEntries(schema.vars.map((v) => [v.id, v]));
  const allowed = new Set(schema.setup?.ai?.vars ?? schema.vars.map((v) => v.id)), rejected = [];
  for (const [id, proposed] of Object.entries(values || {})) {
    const def = varById[id];
    if (!def || !allowed.has(id) || proposed == null) continue;   // null = 기본값 그대로 (v1.59.0)
    const from = state.vars[id];
    // 못 읽는 값은 0 · 글자 "[object Object]"로 넣지 않고 기본값을 둔다 — 거부로 남긴다
    const list = def.type === 'list' && typeof proposed === 'object' ? [].concat(Array.isArray(proposed) ? proposed : proposed.add ?? []).map(readItem).filter(Boolean) : proposed;
    const read = def.type === 'int' || def.type === 'float' ? readNum(proposed) : def.type === 'bool' ? readBool(proposed) : def.type === 'text' && typeof proposed === 'object' ? undefined : list;
    const to = read === undefined ? undefined : coerce(def, def.type === 'enum' && typeof read === 'string' ? read.trim() : read);
    if (to === undefined) { rejected.push({ id, why: `읽을 수 없는 값(${JSON.stringify(proposed).slice(0, 24)})` }); continue; }
    if (to === from) continue;
    if (def.type === 'list' && JSON.stringify(to) === JSON.stringify(from)) continue;
    state.vars[id] = to;
    changeLog.push({ id, from, to, source: 'setup', reason: reasons?.[id] });
  }
  state.meta.setupDone = true; // 값이 비어도 설정 단계는 소비됨 (재시도는 리롤로)
  if (TURN_MIN_KEY in state.vars) state.vars[TURN_MIN_KEY] = 0; // 최초설정 턴에 흐른 시간은 다음 정규 응답에 더하지 않는다 (v1.14.5)
  state.meta.timePin = null;
  return { state, changeLog, firedEvents: [], rejected };
}

/** 최초설정용 보조 모델 프롬프트 — 절대값 + 허용 범위 명세 */
function buildSetupPrompt(schema, state, narrative) {
  const varById = Object.fromEntries(schema.vars.map((v) => [v.id, v]));
  const ids = schema.setup?.ai?.vars ?? schema.vars.map((v) => v.id);
  const specs = ids.map((id) => {
    const v0 = varById[id];
    if (!v0) return null;
    // 기본값 = 지금 값 (v1.13.0) — 프리셋이 정한 값이 여기 있다. 스키마 init을 보이면 보조가 그걸 "기본"으로 되돌려 적어
    // 프리셋마다 다른 칸(시점별 능력치·신분)이 덮였다 (조퇴악녀 — 값은 절대값으로 적용된다)
    const cur = state?.vars?.[id];
    const v = cur === undefined ? v0 : { ...v0, init: cur };
    const d = v.desc ? ` — ${v.desc}` : '';
    const base = `- ${id} (${v.label ?? id}`;
    if (v.type === 'int' || v.type === 'float') {
      const range = [v.min != null ? `최소 ${v.min}` : null, v.max != null ? `최대 ${v.max}` : null].filter(Boolean).join(', ');
      return `${base}, 숫자${range ? ', ' + range : ''}): 기본값 ${JSON.stringify(v.init)}${d}`;
    }
    if (v.type === 'enum') return `${base}, 선택): 다음 중 하나: ${v.enum.join(' | ')} (기본 ${JSON.stringify(v.init)})${d}`;
    if (v.type === 'bool') return `${base}, 참/거짓): 기본 ${JSON.stringify(v.init ?? false)}${d}`;
    if (v.type === 'list') return `${base}, 목록): 문자열 배열로 제시 (최대 ${v.maxItems ?? DEFAULT_LIST_MAX_ITEMS}개, 기본 ${JSON.stringify(v.init ?? [])})${d}`;
    return `${base}, 텍스트 ${v.maxLength ?? DEFAULT_TEXT_MAXLEN}자 이내): 기본 ${JSON.stringify(v.init ?? '')}${d}`;
  }).filter(Boolean).join('\n');

  return [
    '너는 시뮬레이션 초기 설정 관리자다. 아래 대화에서 확정된 시작 상황을 읽고 각 변수의 초기값을 JSON으로 출력하라.',
    '',
    '[설정 가능 변수]', specs, '',
    '[시작 상황 대화]', narrative, '',
    '[규칙]',
    '- 대화에서 정해진 내용을 우선 반영하고, 언급되지 않은 변수는 기본값을 유지하거나 상황에 맞게 자연스럽게 정하라.',
    '- 절대값으로 제시하라 (델타 아님).',
    schema.setup?.ai?.guide ? `- ${schema.setup.ai.guide}` : null,
    '',
    '출력 형식 (JSON만, 다른 텍스트 금지):',
    '{"values": {"변수id": 값}, "reasons": {"변수id": "한 줄 사유"}}',
  ].filter((x) => x !== null).join('\n');
}

/**
 * 응답 텍스트에서 JSON 객체 추출 (관대하게).
 * 추론 모델의 <Thoughts>...</Thoughts> 서두, 코드펜스, 앞뒤 잡담을 전부 견딘다.
 * requiredKey가 있으면 그 키를 가진 첫 객체를 우선하고, 없으면 첫 파싱 성공 객체.
 */
function extractJsonObject(text, requiredKey) {
  if (typeof text !== 'string') return null;
  // 추론(thinking) 블록 제거 — Gemini 등이 JSON 앞에 사고 과정을 뱉는 경우
  let src = text.replace(/<Thoughts>[\s\S]*?<\/Thoughts>/gi, '')
                .replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '');
  // 코드펜스 안 JSON 우선 — 펜스가 여럿이면 전부 (v1.14.5: 첫 펜스가 {"note":…} 같은 딴 객체여도 뒤 펜스의 진짜를 본다).
  // 추론 블록까지 든 원문(text)은 최후의 후보 — 깨끗한 후보에서 뭐라도 건졌으면 원문은 안 본다 (가짜 {"changes":"생각중"} 방지)
  const fences = [...src.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((m) => m[1]);
  const candidates = [...fences, src, text];
  let fallback = null;
  for (const cand of candidates) {
    if (cand === text && src !== text && fallback) break;
    // 균형 잡힌 { } 블록 스캔 (문자열/이스케이프 인지)
    for (let start = cand.indexOf('{'); start !== -1; start = cand.indexOf('{', start + 1)) {
      let depth = 0, inStr = false, esc = false;
      for (let i = start; i < cand.length; i++) {
        const ch = cand[i];
        if (esc) { esc = false; continue; }
        if (inStr) {
          if (ch === '\\') esc = true;
          else if (ch === '"') inStr = false;
          continue;
        }
        if (ch === '"') inStr = true;
        else if (ch === '{') depth++;
        else if (ch === '}') {
          depth--;
          if (depth === 0) {
            try {
              const obj = JSON.parse(cand.slice(start, i + 1));
              if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
                if (!requiredKey || requiredKey in obj) return obj;
                if (!fallback) fallback = obj;
              }
            } catch { /* 다음 후보로 */ }
            break;
          }
        }
      }
    }
  }
  // 필수 키를 가진 객체가 없다 = 출력 상한에 잘렸을 가능성이 크다 (v1.9.8). 완성된 항목까지만 살린다.
  // (폴백은 잘린 바깥 객체 안의 균형 잡힌 조각 — {"hp":-5,"gold":10} — 일 때가 많아 구제가 먼저다)
  if (fallback && (!requiredKey || requiredKey in fallback)) return fallback;
  for (const f of fences) { const sv = salvageTruncatedJson(f, requiredKey); if (sv) return sv; }
  return salvageTruncatedJson(src, requiredKey) || fallback;
}

/**
 * 잘린 JSON 구제 (v1.9.8). 출력 상한에 걸려 끝이 없는 응답에서 **완성된 항목까지**만 살린다.
 * 실사고(2026-09-11, 롤 프로게이머 시뮬 · 변수 51 · 목록 18): 경기 턴엔 10명짜리 목록 일곱이 add/remove
 * 쌍으로 다시 써져 JSON이 상한을 넘겼고, 잘린 응답은 통째로 버려져 "변수가 하나도 안 변하고 제안도 안 뜬다"가 됐다.
 * 자르는 자리는 1~2층(최상위 키 경계 · changes/reasons 안의 항목 경계)뿐 — 목록 연산 하나가 반쯤 써진 채로
 * (add만 있고 remove가 없는) 들어가면 중복 항목이 생기니 그 변수는 통째로 버린다. 살린 객체엔 비열거 __truncated 표식.
 * 후보를 뒤에서부터 JSON.parse로 확인하므로 키 뒤에서 자른 것 같은 틀린 자리는 저절로 걸러진다.
 */
function salvageTruncatedJson(text, requiredKey) {
  if (typeof text !== 'string') return null;
  const closers = (stack) => stack.slice().reverse().map((c) => (c === '{' ? '}' : ']')).join('');
  // 시작 후보마다 — 앞의 { 가 산문 괄호("{메모}")였다면 그건 균형이 맞아 닫히니 건너뛰고 다음 { 에서 다시 본다
  for (let start = text.indexOf('{'); start !== -1; start = text.indexOf('{', start + 1)) {
    const stack = [];
    const cuts = [];               // [잘라낼 끝(배타), 그 자리에서 닫아야 할 괄호들]
    let inStr = false, esc = false, broken = false, closed = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (esc) { esc = false; continue; }
      if (inStr) {
        if (ch === '\\') esc = true;
        else if (ch === '"') { inStr = false; if (stack.length && stack.length <= 2) cuts.push([i + 1, closers(stack)]); }
        continue;
      }
      if (ch === '"') { inStr = true; continue; }
      if (ch === '{' || ch === '[') { stack.push(ch); continue; }
      if (ch === '}' || ch === ']') {
        if (!stack.length) { broken = true; break; }   // 짝 안 맞는 닫힘 — 이 시작점은 버린다
        stack.pop();
        if (!stack.length) { closed = true; break; }   // 균형 잡힌 객체 — 잘린 게 아니다 (못 읽은 건 다른 이유)
        if (stack.length <= 2) cuts.push([i + 1, closers(stack)]);
        continue;
      }
      if (ch === ',' && stack.length && stack.length <= 2) cuts.push([i, closers(stack)]);
    }
    if (broken || closed) continue;
    for (let k = cuts.length - 1, tries = 0; k >= 0 && tries < 400; k--, tries++) {
      const [end, close] = cuts[k];
      const cand = text.slice(start, end).replace(/,\s*$/, '') + close;
      try {
        const obj = JSON.parse(cand);
        if (!obj || typeof obj !== 'object' || Array.isArray(obj) || !Object.keys(obj).length) continue;
        if (requiredKey && !(requiredKey in obj)) continue;
        Object.defineProperty(obj, '__truncated', { value: true, enumerable: false });
        return obj;
      } catch { /* 다음 후보 */ }
    }
  }
  return null;
}

/** 최초설정 응답 파싱 */
function parseSetupResponse(text) {
  const obj = extractJsonObject(text, 'values');
  if (!obj) return null;
  return { values: obj.values || {}, reasons: obj.reasons || {} };
}

// ── ② 응답 단계 (afterRequest/output) ────────────────────────
// changes: 보조 모델 제안 { id: number(델타) | string | bool }
// reasons: { id: '사유' } (선택)
// 반환: { state, changeLog, firedEvents }

/** 보조 모델 델타만 적용 (캡·검증) — outputPhase 내부와 지연 소급 적용에서 공용 */
/** changes 안에 넣어 온 move_at을 끌어올린다 — VN 봇이고 그 이름의 변수가 없을 때만 (liftClock과 같은 관대함) */
function liftMove(schema, changes, moveAt, sceneMoves, sceneStart) {
  const v = changes?.move_at, rows = changes?.scene_moves, open = changes?.scene_start;
  if ((v === undefined && rows === undefined && open === undefined) || !vnMod.vnConfig(schema)) return { changes, moveAt, sceneMoves, sceneStart };
  const rest = { ...changes };
  if (v !== undefined && !(schema.vars || []).some((x) => x.id === 'move_at')) {
    delete rest.move_at;
    if (typeof v === 'string' && v.trim()) moveAt ??= v.trim().slice(0, 80);
  }
  if (rows !== undefined && !(schema.vars || []).some((x) => x.id === 'scene_moves')) {
    delete rest.scene_moves;
    if (Array.isArray(rows)) sceneMoves ??= rows;
  }
  if (open !== undefined && !(schema.vars || []).some((x) => x.id === 'scene_start')) {
    delete rest.scene_start;
    sceneStart ??= placeText(open);
  }
  return { changes: rest, moveAt, sceneMoves, sceneStart };
}
/** 보조가 적은 장소 이름 — 글자 그대로거나 {"place": "이름"} (v1.77.1) */
function placeText(x) {
  const s = x && typeof x === 'object' ? x.place : x;
  return typeof s === 'string' && s.trim() ? s.trim().slice(0, 100) : null;
}

// 동선은 표시용이다. 최종 장소는 기존 changes 검증을 거친 상태만 믿는다.
// 왕복은 장소 델타가 비어도 된다. 이동 하나가 깨지면 엉뚱한 곳에 멈추지 않도록 종전의 단일 이동으로 돌아간다.
// 단추가 먼저 옮긴 턴(meta.vnFrom)은 보조가 적은 시작 장소(sceneStart)에서 출발한다 (v1.77.1).
function vnMoveOf(schema, before, after, moveAt, sceneMoves, sceneStart) {
  const pv = vnMod.placeVarOf(schema), left = before.meta.vnFrom || null;
  if (!pv || (!moveAt && !sceneMoves && !(left && sceneStart))) return null;
  const at = (s) => String(makeLookup(schema, s.vars)(pv) ?? '');
  const sent = at(before), to = at(after);
  const allow = schema.updater?.allow?.find((a) => a.id === pv);
  const def = schema.vars.find((v) => v.id === pv);
  const bg = vnMod.vnConfig(schema).bg;
  const asked = !!allow && !!def && bg.pattern.includes('{place}') && !!after.meta.auxOpen?.includes(pv);
  const known = (place) => (def.type === 'enum' ? def.enum.includes(place) : Object.prototype.hasOwnProperty.call(bg.places, place));
  const open = (place) => place === sent || place === left?.place || valueOpen(schema, before, allow, place);
  const start = asked && left && sceneStart && known(sceneStart) && open(sceneStart) ? sceneStart : null, from = start ?? left?.place ?? sent;
  const single = (start ?? sent) !== to && moveAt ? { ...(start ? { start } : {}), anchor: moveAt } : start ? { start } : null;
  if (!asked || !Array.isArray(sceneMoves) || !sceneMoves.length || sceneMoves.length > vnMod.VN_MAX_MOVES) return single;
  const moves = [];
  for (const row of sceneMoves) {
    const place = typeof row?.place === 'string' ? row.place.trim() : '';
    const anchor = typeof row?.anchor === 'string' ? row.anchor.trim() : '';
    if (!place || place.length > 100 || anchor.length < 4 || anchor.length > 80) return single;
    if (!known(place) || !open(place)) return single;
    const clock = left?.slept != null && typeof row.time === 'string' ? /^\s*([01]?\d|2[0-3]):([0-5]\d)\s*$/.exec(row.time) : null;
    if (place !== (moves[moves.length - 1]?.place ?? from)) moves.push({ place, anchor, ...(clock ? { time: `${clock[1].padStart(2, '0')}:${clock[2]}` } : {}) });
  }
  if (!moves.length || moves[moves.length - 1].place !== to) return single;
  return { ...single, moves };
}

function applyChangesToState(schema, prevState, changes, reasons, seenText = null, suggest = null, conflicts = null, detected = null, { clock = null, dayPassed = false, moveAt = null, sceneMoves = null, sceneStart = null } = {}) {
  const state = reconcileState(schema, clone(prevState));
  delete state.meta.auxMiss;   // 늦게라도 받았다 (v1.58.0)
  const changeLog = [];
  const openIds = Array.isArray(prevState?.meta?.auxOpen) ? new Set(prevState.meta.auxOpen) : null; // 프롬프트가 연 집합 (v1.14.6)
  ({ changes, moveAt, sceneMoves, sceneStart } = liftMove(schema, changes, moveAt, sceneMoves, sceneStart));
  ({ changes, clock } = liftClock(schema, changes, clock));
  // 그 턴의 시간 규칙은 이미 돌았다 (v1.59.0): 고정표가 정한 턴이면 보조의 분을 버리고, 사건이 굳혀 둔 몫(쓰러져 여덟 시간)이 있으면 시각 보고가
  // 그것을 덮지 않게 비킨다 — 처음부터 온 답과 같은 결과가 되도록
  const owed = takeSkips(schema, state);
  if (state.meta.timeFixed) { changes = { ...changes }; delete changes[SKIP_MIN]; clock = null; }
  if (owed[SKIP_DAY] || owed[SKIP_MIN]) clock = null;
  const fresh = [];
  const rejected = applyLLMChangesInto(schema, state, changes, reasons, changeLog, seenText, openIds, fresh);
  trimDayCloseEcho(schema, state, changeLog);   // 🌙 메아리 (v1.19.1) — 소급 경로도 그 출력의 보고다 (firedThisSend·깃발은 그 턴 것 그대로)
  // 시각 보고 (v1.19.0) — 지연 경로도 시각 보고 프롬프트로 물었다. 안 받으면 보조가 분을 안 적었으니 시간이 통째로 멈춘다.
  // 옮긴 skip_day/skip_min은 다음 전송 단계의 소비가 굳힌다 (소급 경로의 다른 시간 보고와 같다)
  applyClockReport(schema, state, clock, changeLog, dayPassed);
  trimMidnight(schema, state, changeLog);
  {
    const at = state.vars[EPOCH_KEY], mine = (Number(state.vars[SKIP_DAY]) || 0) * MIN_PER_DAY + (Number(state.vars[SKIP_MIN]) || 0);   // 다음 전송이 굳힐, 이 답의 몫
    shiftFreshDue(schema, state, fresh, at, typeof at === 'number' ? at + mine : at, changeLog);
    giveSkips(state, owed);
  }
  if (suggest != null) state.meta.suggestions = sanitizeSuggestions(schema, suggest);
  // 불일치 신고 — 소급 경로에서도 통지로만. 다음 전송에 실린다 (한 턴 늦지만 안 실리는 것보단 낫다)
  pushConflictNotifies(state, conflicts);
  // 감지 신고 — 소급 경로에서는 있으면 얹기만 한다 (빈 신고로 지우면, 이 응답보다 새 출력이
  // 세워 둔 해제 표를 밟는다. 교체는 정규 경로 outputPhase의 몫)
  if (schema.updater?.wordDetect !== false) {
    const det = sanitizeDetected(schema, detected);
    if (det.length) state.meta.wordUnlock = { ...(state.meta.wordUnlock || {}), ...Object.fromEntries(det.map((id) => [id, true])) };
  }
  if (vnMod.vnConfig(schema)) state.meta.vnMove = vnMoveOf(schema, prevState, state, moveAt, sceneMoves, sceneStart) ?? state.meta.vnMove ?? null;
  // 지연·브리지 소급 경로 — outputPhase가 이미 자기 몫을 쓴 뒤라 이어 붙인다
  recordChangeMemo(schema, state, changeLog, true);
  return { state, changeLog, rejected };
}

/**
 * 불일치 신고 정제 + 통지 합류 (v0.71, 신고 전용 채널).
 * 보조가 "서사는 이렇게 선언했는데 시스템 관리 항목이라 조정 못 한다"를 보고하면,
 * 변수는 그대로 두고 통지에만 얹는다. 다음 턴 상태 블록의 [이벤트] 줄로 나가므로
 * 메인 모델이 시스템 상태 쪽으로 서사를 되돌릴 근거가 된다. 유저에게는 패널 요약에 보인다.
 */
function sanitizeConflicts(list) {
  if (!Array.isArray(list)) return [];
  return list.filter((s) => typeof s === 'string' && s.trim())
    .map((s) => s.trim().replace(/\s+/g, ' ').slice(0, 160))
    .slice(0, 3);
}

function pushConflictNotifies(state, conflicts) {
  for (const c of sanitizeConflicts(conflicts)) {
    state.meta.pendingNotifies.push(`⚠ 시스템 미확정: ${c} — 상태에 반영되지 않았다. 서사를 현재 상태에 맞춰라.`);
  }
}

/**
 * 감지 신고 정제 (v0.74, 연성 축의 신고 채널 — conflicts의 쌍둥이).
 * 낱말 게이트에 닫힌 변수를 서사가 명백히 서술했다고 보조가 신고하면, 그 턴에는 아무것도
 * 안 바꾸고 **다음 전송 한 번만** 낱말 필터를 우회해 연다. 신고 자체에 쓰기 권한이 없어
 * 게이트의 존재 이유(등장 안 한 변수의 드리프트)는 그대로 지켜진다 — 열린 뒤의 변화도
 * 여전히 상한·coerce를 통과한다.
 */
function sanitizeDetected(schema, list) {
  if (!Array.isArray(list)) return [];
  const gated = new Set((schema.updater?.allow || []).filter((a) => a.mentions).map((a) => a.id));
  return [...new Set(list.filter((s) => typeof s === 'string').map((s) => s.trim())
    .filter((s) => gated.has(s)))].slice(0, 4);
}

/** 다음 전송 1회분 해제 표를 갈아끼운다 — 매 출력마다 교체라 유효 기간이 정확히 한 전송이다 */
function consumeDetected(schema, state, detected) {
  if (schema.updater?.wordDetect === false) { delete state.meta.wordUnlock; return; }
  const det = sanitizeDetected(schema, detected);
  if (det.length) state.meta.wordUnlock = Object.fromEntries(det.map((id) => [id, true]));
  else delete state.meta.wordUnlock;
}

/** @param seenText 이번 턴 글. 주면 그때 열어 준 변수만 받는다 (auxAllowList와 같은 기준) */
/** @returns 거부 원장 [{id, why}] (v1.14.5) — 전엔 허용 밖·숫자 아님·선택지 밖·목록 통째 교체가 전부 말없이 버려져 "왜 안 바뀌었나"를 알 길이 없었다 */
function applyLLMChangesInto(schema, state, changes, reasons, changeLog, seenText = null, openIds = null, fresh = null) {
  const varById = Object.fromEntries(schema.vars.map((v) => [v.id, v]));
  const rejected = [];
  const short = (x) => JSON.stringify(x ?? null).slice(0, 24);
  // state를 같이 넘겨 whenArmed 게이트를 적용 시점에도 강제한다 —
  // 브리지·지연 소급(seenText 없음)에서도 액션 잠금만은 결정적으로 걸린다
  const allowById = Object.fromEntries((openIds
    ? (schema.updater?.allow || []).filter((a) => openIds.has(a.id)) // 소급 경로: 프롬프트가 연 집합 그대로 (v1.14.6)
    : auxAllowList(schema, seenText, state)).map((a) => [a.id, a]));
  for (const [id, proposed] of Object.entries(changes || {})) {
    const def = varById[id];
    const allow = allowById[id];
    if (!def || !allow) { rejected.push({ id, why: !def ? '없는 변수' : '이번 턴 닫힘(허용 밖·게이트)' }); continue; }
    if (proposed == null) continue;   // null = 안 바뀜 (v1.59.0)
    const from = state.vars[id];
    let to;
    if (def.type === 'int' || def.type === 'float') {
      if (typeof proposed === 'string' && !proposed.trim()) continue;
      let delta = readNum(proposed);
      if (delta === undefined) { rejected.push({ id, why: `숫자 아님(${short(proposed)})` }); continue; }
      if (delta === 0) continue;
      const gainCap = allow.maxGain ?? allow.maxDelta;
      const lossCap = allow.maxLoss ?? allow.maxDelta;
      if (delta > 0 && gainCap != null) delta = Math.min(gainCap, delta);
      if (delta < 0 && lossCap != null) delta = Math.max(-lossCap, delta);
      if (delta > 0 && state.bonds) { delta = Math.min(delta, bondMod.room(schema, state, id)); if (!(delta > 0)) continue; }   // 관계 단계 (v1.67.0) — 하루 상한
      to = coerce(def, from + delta);
      if (state.bonds && to > from) bondMod.noteGain(schema, state, id, to - from);
    } else if (def.type === 'text') {
      if (typeof proposed === 'object') { rejected.push({ id, why: `글이 아님(${short(proposed)})` }); continue; }
      const cap = allow.maxLength ?? def.maxLength ?? DEFAULT_TEXT_MAXLEN;
      to = coerce({ ...def, maxLength: cap }, proposed);
      if (String(proposed ?? '').length > cap) rejected.push({ id, why: `${cap}자로 잘림`, soft: true });
    } else if (def.type === 'list') {
      // {"add": [...], "remove": [...]} 연산만 허용 (전체 교체 금지 — 아이템 증발 방지)
      if (typeof proposed !== 'object' || proposed === null || Array.isArray(proposed)) { rejected.push({ id, why: '목록은 {"add","remove"} 연산만' }); continue; }
      // 보조 모델이 "@+1080"(3년)이라고만 써도 여기서 실제 날짜로 굳는다 — 산술은 시스템 몫
      const raw = proposed.add == null ? null : [].concat(proposed.add).map((x) => readItem(x) ?? x);
      const ops = raw ? { ...proposed, add: resolveRelativeExpiry(schema, state, id, raw) } : proposed;
      const notes = [];
      to = applyListOps(def, from, ops, notes);
      if (raw && fresh) raw.forEach((x, i) => { if (/@\+\d/.test(String(x)) && ops.add[i] !== x) fresh.push({ id, item: String(ops.add[i]).trim() }); });   // 날을 건너뛴 답이면 shiftFreshDue가 민다
      for (const n of notes) rejected.push({ id, why: n, soft: true });
    } else {
      to = def.type === 'bool' ? readBool(proposed) : coerce(def, typeof proposed === 'string' ? proposed.trim() : proposed); // enum(목록 밖 거부) / bool
      if (to === undefined) { rejected.push({ id, why: `${def.type === 'bool' ? '참 · 거짓이 아님' : '선택지 밖'}(${short(proposed)})` }); continue; }
      if (to !== from && !valueOpen(schema, state, allow, to)) { rejected.push({ id, why: `아직 닫힌 값(${short(to)})` }); continue; }
    }
    if (to === undefined || to === from) continue;
    if (def.type === 'list' && JSON.stringify(to) === JSON.stringify(from)) continue;
    state.vars[id] = to;
    changeLog.push({ id, from, to, source: 'llm', reason: reasons?.[id] });
  }
  return rejected;
}

// ── ② 응답 단계 (afterRequest/output) ────────────────────────
function outputPhase(schema, sendState, changes, reasons, { rng, rngSub = null, seenText = null, pinText = null, suggest = null, conflicts = null, detected = null, board = null, shop = null, msgr = null, stream = null, gazette = null, quests = null, choices = null, dayPassed = false, clock = null, sheetNotes = null, sheetMoment = false, moveAt = null, sceneMoves = null, sceneStart = null } = {}) {
  const state = reconcileState(schema, clone(sendState));
  const changeLog = [];
  const firedEvents = [];
  const cast = streamMod.begin(schema, state);   // 라이브 방송 (v1.42.0) — 요청을 보낸 그 상태로 이 응답이 라이브인지 찍는다. 델타보다 먼저
  ({ changes, moveAt, sceneMoves, sceneStart } = liftMove(schema, changes, moveAt, sceneMoves, sceneStart));
  ({ changes, clock } = liftClock(schema, changes, clock));   // 시각 보고 (v1.19.0) — changes 안에 넣어 온 것도

  // 5. 보조 모델 델타 적용 — 지난 턴 신고(wordUnlock)가 있으면 여기서 소비된다
  // (auxAllowList가 state로 읽는다). 그래서 해제 표 교체(5.3)는 반드시 이 뒤여야 한다.
  // 프롬프트가 연 집합을 기록 (v1.14.6) — 지연·브리지 소급 적용이 "그때 열렸던 변수"를 그대로 쓰게. 전엔 적용 시점 상태로 다시
  // 판정해 감지 해제(wordUnlock)·시간 고정(timePin)·갈림길 동결이 이미 지난 뒤라 프롬프트와 적용이 어긋났다 (점검 영역 2).
  state.meta.auxOpen = auxAllowList(schema, seenText, state).map((a) => a.id);
  const fresh = [], clockAtStart = state.vars[EPOCH_KEY];   // 새로 적은 기한 — 시간 소비(5.5) 뒤에 넘긴 날만큼 민다
  const rejected = applyLLMChangesInto(schema, state, changes, reasons, changeLog, seenText, null, fresh);
  // 5.1 다음 행동 제안 (v0.43) — 보조 응답에 실려 오면 여기서 갈아끼운다 (변수가 아니라 meta)
  if (suggest != null) state.meta.suggestions = sanitizeSuggestions(schema, suggest);
  // 5.2 서사-시스템 불일치 신고 (v0.71) — **신고 전용, 변수에는 절대 반영하지 않는다.**
  // 통지로만 흘러 다음 턴 [이벤트] 줄에 실린다 → 서사가 스스로 물러나는 자기 수복 유도.
  // 쓰기 권한이 없어 이중 계산·환각 보정이 원천 불가능한, 정합 패스의 안전한 반쪽이다.
  pushConflictNotifies(state, conflicts);
  // 5.3 감지 신고 (v0.74) — 연성 축의 신고 채널. 이번 신고분으로 해제 표를 갈아끼운다
  // (다음 전송 한 번만 유효). 이 턴의 changes에 신고 변수가 섞여 있어도 5에서 이미
  // 게이트에 걸러졌다 — 신고와 반영이 같은 턴에 겹치는 일은 구조적으로 없다.
  consumeDetected(schema, state, detected);

  // 5.33 🌙 메아리 (v1.19.1) — 하루 닫기 버튼이 넘긴 밤을 보조가 skip_day로 또 넘겼으면 하루를 뺀다 (유령 밤 빗장의 숫자판).
  // 동기화가 도는 턴이면 보조의 skip_min도 버린다. 시각 보고(5.35)보다 앞이라 시각의 날짜 계산도 뺀 값을 쓴다
  trimDayCloseEcho(schema, state, changeLog);

  // 5.35 시각 보고 (v1.19.0) — 보조가 "장면이 끝난 시각"을 적어 왔으면 [지금]과의 차이를 skip_day/skip_min으로 옮긴다.
  // 하루 넘김 신고(5.4)·시간 고정표(5.45)보다 앞이라, 두 쪽이 이 값 위에서 종전대로 이긴다 (신고면 아예 안 옮긴다).
  applyClockReport(schema, state, clock, changeLog, dayPassed);

  // 5.4 하루 넘김 대리 정산 (v1.7.0) — 버튼을 안 눌렀는데 서사가 하루를 넘겼을 때.
  // 돌리는 것은 **그 버튼과 똑같은 effects 한 벌**이라 두 입구가 갈라지지 않는다.
  // 시간 소비(5.5)보다 먼저여서, 정산이 굳힌 skip_day/skip_min이 이번 턴 날짜에 바로 반영된다
  // (day_break 깃발을 세우는 계열은 wake_at이 '미정'인 동안 동기화 이벤트가 안 도는 게 규격이라
  //  이 자리에서 세워도 시각을 잘못 굳히지 않는다).
  // 막는 것 셋: ① 유령 밤 — 이번 사이클에 그 버튼이 이미 발동했으면 무시 (버튼을 누른 턴의 밤
  // 장면을 보조가 보고 또 신고하는 메아리. idol v0.87.2 실사고를 구조로 옮긴 것)
  // ② 보조가 skip_day를 직접 올린 턴 — 명시한 숫자가 이긴다 (이중 진행 방지)
  // ③ 액션의 when이 거짓이면 무시 (죽었는데 밤이 넘어가는 따위)
  let dayClosed = false;
  const dcAction = dayCloseAction(schema);
  if (dayPassed === true && dcAction) {
    const firedNow = !!state.meta.firedThisSend?.[dcAction.id];
    const skipBumped = changeLog.some((c) => c.id === SKIP_DAY && c.source === 'llm' && Number(c.to) > Number(c.from));
    let gateOpen = true;
    if (dcAction.when) {
      try { gateOpen = truthy(evaluate(dcAction.when, makeLookup(schema, state.vars), null)); }
      catch { gateOpen = false; }
    }
    if (!firedNow && !skipBumped && gateOpen) {
      // 버튼 경로(sendPhase)와 같은 일을 한다 (v1.14.5) — 전엔 효과만 돌려 판정 보너스·전달문이 빠지고 쿨다운이 안 걸려
      // 이틀 연속 하루 닫기가 됐다 ("두 입구가 갈라질 수 없다"는 약속 위반). 전투 안무 판정은 라운드 입력이 없어 대리 불가 — 건너뛴다.
      const chkD = dcAction.check ? (schema.checks || []).find((c) => c.id === dcAction.check) : null;
      const dcCheck = chkD && !(chkD.fight && typeof chkD.fight === 'object') ? rollCheck(schema, state, chkD, rng, changeLog) : null;
      const was = paperMod.wantsPaper(schema, state, dcAction.id) ? { ...state.vars } : null;
      applySets(schema, state, dcAction.effects, rng, changeLog, `action:${dcAction.id}`);
      if (was) paperMod.firePapers(schema, state, dcAction.id, was, 'out');
      if (dcAction.inject) state.meta.pendingNotifies.push(dcAction.inject);
      if (dcCheck) { state.meta.pendingNotifies.push(dcCheck.line); if (dcCheck.inject) state.meta.pendingNotifies.push(dcCheck.inject); }
      state.meta.firedThisSend[dcAction.id] = true;
      if ((dcAction.mode || 'oneshot') === 'oneshot') state.meta.actionLastUsed[dcAction.id] = state.meta.turn;
      {
        const tcfgD = timeConfig(schema);
        const pinsD = tcfgD ? tcfgD.pins.filter((p) => p.action === dcAction.id) : [];
        const setPinD = pinsD.find((p) => p.mode === 'set');
        // set은 5.45에서 보조 추정을 이 값으로 갈아끼운다(proxy 표식), add는 지금 얹는다
        if (setPinD) state.meta.timePin = { min: setPinD.min, label: setPinD.label || setPinD.action, proxy: true };
        applyTimePins(schema, state, pinsD.filter((p) => p.mode === 'add'), changeLog, 'timePin');
      }
      const ps = schema.promptState || {};
      if (ps.dayCloseGuide !== false) {
        state.meta.pendingNotifies.push(typeof ps.dayCloseGuide === 'string' && ps.dayCloseGuide.trim()
          ? ps.dayCloseGuide : DEFAULT_DAYCLOSE_NOTIFY);
      }
      dayClosed = true;
    }
  }
  if (!dayClosed) trimMidnight(schema, state, changeLog);   // 정산 없이 자정을 넘기지 않는다 (v1.29.1)

  // 5.45 시간 고정표 — 낱말 항목 + 전송 단계 액션 set의 마무리 (v1.9.11).
  // 액션 set이 이미 굳었으면 이번 턴 보조 추정(skip_min 델타)은 0으로 버리고, 낱말 add만 그 위에 더한다.
  // 아니면 낱말 항목을 그대로 적용한다 (set은 추정을 갈아끼움, add는 얹음).
  {
    const tcfgP = timeConfig(schema);
    // 하루 닫기 대리(5.4)가 돈 턴 — 그 정산이 정한 다음 아침이 이긴다. 전엔 0으로 버려 정산만 돌고 날짜가 안 갔다 (v1.54.0)
    const closedOwn = dayClosed && !!state.meta.timePin && !state.meta.timePin.proxy;
    if (tcfgP && tcfgP.pins.length && !closedOwn) {
      // 루아·off 모드도 서사+유저 글로 판정 (v1.14.6). ⏩ 빨리 가기 턴은 낱말을 안 본다 — 몰아 쓴 서사가 여러 날의 낱말을 담아
      // add가 정산날 너머로 시계를 밀었다(최종 검토). 날짜는 반복이 정했다
      // 하루 닫기 대리가 돈 턴이면 낱말 set은 쉰다 (v1.59.0) — 정산이 정한 이튿날 아침을 "수업 50분"이 덮어, 돈은 빠졌는데 날짜는 안 갔고 그날 밤에 또 정산됐다
      const hit = state.meta.ffRan?.days > 0 ? [] : tcfgP.pins.filter((p) => !p.action && !(dayClosed && p.mode === 'set') && pinMatchesText(p, pinText ?? seenText));
      if (state.meta.timePin) {
        const from = Number(state.vars[SKIP_MIN]) || 0;
        // 전송 단계 set은 이미 굳었으니 0으로(보조 추정 버림). 대리 정산(proxy)의 set은 아직이라 그 값으로 갈아끼운다 (v1.14.5)
        const target = state.meta.timePin.proxy ? Number(state.meta.timePin.min) || 0 : 0;
        if (from !== target && schema.vars.some((v) => v.id === SKIP_MIN)) {
          state.vars[SKIP_MIN] = target;
          changeLog.push({ id: SKIP_MIN, from, to: target, source: 'timePin' });
        }
        applyTimePins(schema, state, hit.filter((p) => p.mode === 'add'), changeLog, 'timePin');
      } else {
        applyTimePins(schema, state, hit, changeLog, 'timePin');
      }
      // 보조 답 없이 도는 턴이면 적어 둔다 — 늦게 온 답이 그 시간을 또 세지 않게 (v1.59.0)
      if (!Object.keys(changes || {}).length && clock == null && (state.meta.timePin || hit.some((p) => p.mode === 'set'))) state.meta.timeFixed = true;
    }
    state.meta.timePin = null;
  }

  // 5.5 시간 진행 소비 — 보조가 보고한 진행량(skip_day/skip_min 델타)을 epoch에 굳힌다.
  // onTurn·이벤트보다 먼저라, 날짜 조건(dom == 1 등)이 걸린 이벤트가 새 날짜를 보고 발동한다.
  // perTurn 턴 틱은 ⏩ 빨리 가기가 걸려 있거나(멈춘 턴·사건 턴 — 남은 날은 반복이 넘긴다) 이번 전송에 틱을 냈으면 쉰다 —
  // 안 쉬면 정산날에 닿은 뒤 하루가 더 갔다(일 → 월, 최종 검토 사소함 → 유저 요청으로 고침).
  // 단 이번 응답 단계에서 하루 닫기 대리(5.4, 보조의 day_passed)가 그날을 닫았으면 틱을 낸다 — 안 내면 다음 반복이 같은 날을 또 닫는다
  consumeTimeSkips(schema, state, changeLog, { perTurnTick: dayClosed || !(state.meta.ff || state.meta.ffRan?.ticks > 0) });
  shiftFreshDue(schema, state, fresh, clockAtStart, state.vars[EPOCH_KEY], changeLog);

  // 5.7 커뮤니티 보드 (v0.95) — 보조가 실어 온 델타 적용 + 지표 표류(매 턴, 시드 rng).
  // 시간 소비 뒤여야 새 글의 날짜 도장이 이번 턴의 새 날짜로 찍힌다.
  // rng 갈래 (v1.14.5) — 보드 글·의뢰·갈림길 섞기는 보조 응답 양만큼 난수를 먹어 그 뒤 onTurn·이벤트·랜덤 굴림을 밀어냈다
  // (리롤해도 같은 눈이라는 약속이 보드 글 수에 따라 깨짐). 하위 시스템마다 제 갈래를 쓴다. 호스트가 안 주면 옛 방식.
  const subRng = (label) => (rngSub ? rngSub(label) : rng);
  if (boardMod.boardConfig(schema)) boardMod.applyDelta(schema, state, board, { rng: subRng('board') });
  // 5.8 상점 첫 입고 (v0.96) — 재고가 비어 있을 때만 요청했으므로, 온 것만 채운다
  if (shop != null && shopMod.shopConfig(schema)) {
    const sr = shopMod.applyStock(schema, state, shop, undefined, makeLookup);
    if (sr?.rejected?.length) rejected.push({ id: '상점', why: `입고 ${sr.rejected.length}건 거부 — ${[].concat(sr.rejected).slice(0, 2).map(String).join('; ').slice(0, 80)}` });
  }
  // 5.9 메신저 선톡 (v1.2.0) — 선톡이 뜬 턴만 요청했으므로, 온 것만 붙인다
  if (msgr != null && msgrMod.msgrConfig(schema)) {
    const got = msgrMod.applyDelta(schema, state, msgr);
    changeLog.push(...got.changeLog);
    noteTalk(schema, changeLog, got.rooms);
  }
  // 5.92 라이브 방송 (v1.42.0) — 시청자 채팅을 붙이고, 이번 후원의 효과를 한 번 낸다
  if (cast.live) {
    streamMod.applyLines(schema, state, stream, { gift: cast.gift });
    if (cast.gift) applySets(schema, state, streamMod.streamConfig(schema).gift.effects, null, changeLog, 'stream:gift', { gift: cast.gift.amount });   // 식의 gift = 이번 금액 (v1.62.0)
    const won = streamMod.settle(schema, state);   // 방송의 기록과 목표 (v1.62.0) — 이번에 목표를 채웠으면 그 효과
    if (won.length) applySets(schema, state, won, null, changeLog, 'stream:goal');
  }
  streamMod.roll(schema, state, subRng('stream'));   // 다음 응답의 후원 (v1.62.0, 추첨을 쓰는 봇만)
  // 5.95 의뢰판 (v1.7.9) — 게시 마감은 매 턴 시스템이 걷고(시간 소비 뒤라 새 날짜 기준), 온 게시만 얹는다
  if (questMod.questConfig(schema)) {
    const qnow = questMod.nowOf(schema, state, makeLookup);
    const gone = questMod.pruneExpired(schema, state, qnow);
    if (gone) changeLog.push({ id: 'questBoard', from: '게시', to: `마감 ${gone}건`, source: 'system' });
    if (quests != null) {
      const qr = questMod.applyOffers(schema, state, quests, { now: qnow, rng: subRng('quest') });
      if (qr?.rejected?.length) rejected.push({ id: '의뢰판', why: `게시 ${qr.rejected.length}건 거부` });
    }
  }
  // 5.96 보조 갈림길 (v1.8.0) — 부탁했던 턴(liveAsk)에 온 것을 건다. 깃발은 여기서 소비된다.
  // 이벤트(7·8)보다 먼저라 이번 턴 스키마 갈림길은 "동시 1개" 규약대로 미뤄진다.
  if (choiceMod.liveConfig(schema)) {
    const lr = choiceMod.applyLive(schema, state, choices, subRng('live'));
    if (lr.posted) changeLog.push({ id: lr.cfg.label, from: null, to: `선택지 ${lr.posted}개`, source: 'liveChoices' });
    if (lr.rejected?.length) rejected.push({ id: lr.cfg?.label || '갈림길', why: `선택지 ${lr.rejected.length}건 거부 — ${[].concat(lr.rejected).slice(0, 2).map(String).join('; ').slice(0, 80)}`, soft: !!lr.posted });
  }

  // 6. 정기 틱
  applySets(schema, state, schema.rules?.onTurn, rng, changeLog, 'onTurn');

  // 6.5 갈림길 타임아웃 — 제시된 지 timeout턴이 지나도록 안 고르면 **마지막 항목**이 자동 결정된다
  // (마지막은 "외면한다"류의 조건 없는 항목을 두는 게 규격 — 조건이 있고 거짓이면 효과 없이 지나간다)
  if (state.meta.pendingChoice) {
    const pcEv = pendingChoiceEvent(schema, state);
    if (!pcEv) {
      state.meta.pendingChoice = null; // 스키마에서 사라진 갈림길 — 방어
      state.meta.pendingChoicePick = null;
    } else if (pcEv.timeout != null && state.meta.turn - state.meta.pendingChoice.turn >= pcEv.timeout) {
      const last = pcEv.choices[choiceMod.fallbackIndex(pcEv)]; // v1.13.0 — 섞인 보조 갈림길은 worst 태그 항목
      const ok = choiceOpen(schema, state.vars, last);
      if (ok) {
        // 판정 달린 선택지(v1.8.0)는 여기서도 굴린다 — 이벤트 판정과 같이 [판정] 줄은 통지로 다음 전송에
        const checkById = Object.fromEntries((schema.checks || []).map((c) => [c.id, c]));
        const cr = last.check && checkById[last.check] ? rollCheck(schema, state, checkById[last.check], rng, changeLog) : null;
        applySets(schema, state, last.effects, rng, changeLog, `choice:${pcEv.id}`);
        state.meta.pendingNotifies.push(`[선택] ${last.label} (정하지 않아 그렇게 흘러갔다)`);
        if (last.inject) state.meta.pendingNotifies.push(last.inject);
        if (cr) { state.meta.pendingNotifies.push(cr.line); if (cr.inject) state.meta.pendingNotifies.push(cr.inject); }
      } else {
        state.meta.pendingNotifies.push('선택의 순간이 지나갔다.');
      }
      state.meta.pendingChoice = null;
      state.meta.pendingChoicePick = null;
    }
  }

  // 7. 조건 이벤트
  // 판정 달린 이벤트: 굴림·등급 효과는 지금 적용되고, [판정] 줄은 통지에 실려 다음 전송에 합류한다.
  // 순서는 액션과 같다 — 굴림이 먼저(굴림식이 소모성 변수를 읽는다), 이벤트 자체 효과가 나중.
  // 갈림길(choices) 이벤트는 발동하면서 pendingChoice로 들어간다 — 동시 1개 상한이라,
  // 하나가 걸려 있는 동안 다른 갈림길은 (자기 자신 포함) 발동을 미룬다. 일반 이벤트는 정상.
  const checkById = Object.fromEntries((schema.checks || []).map((c) => [c.id, c]));
  for (const ev of schema.rules?.events || []) try {
    if (ev.once && state.meta.firedOnce[ev.id]) continue;
    if (Array.isArray(ev.choices) && ev.choices.length && state.meta.pendingChoice) continue;
    const lookup = makeLookup(schema, state.vars);
    if (!truthy(evaluate(ev.when, lookup, null))) continue;
    let checkResult = null;
    if (ev.check && checkById[ev.check]) checkResult = rollCheck(schema, state, checkById[ev.check], rng, changeLog);
    applySets(schema, state, ev.effects, rng, changeLog, `event:${ev.id}`);
    if (ev.notify) state.meta.pendingNotifies.push(fillText(schema, state, ev.notify));   // {변수}는 효과 뒤의 값으로 (v1.70.0)
    if (checkResult) {
      state.meta.pendingNotifies.push(checkResult.line);
      if (checkResult.inject) state.meta.pendingNotifies.push(checkResult.inject);
    }
    if (Array.isArray(ev.choices) && ev.choices.length) {
      state.meta.pendingChoice = { id: ev.id, turn: state.meta.turn };
      state.meta.pendingChoicePick = null;
    }
    // 보조 갈림길 트리거 (v1.8.0) — 깃발만 세운다. 보조 호출은 이미 지났으니 다음 턴 응답 뒤에 선택지가 온다
    triggerLive(schema, state, ev);
    if (ev.once) state.meta.firedOnce[ev.id] = true;
    state.meta.eventLastFired[ev.id] = state.meta.turn;
    firedEvents.push(ev.id);
  } catch (e) { failLine(state, `이벤트 ${ev.id}`, e); }

  // 8. 랜덤 이벤트 추첨 — 옛 방식(턴마다 chancePerTurn으로 굴림) 또는 사건 게이지(v1.14.0, 작중 시간으로 차는 숨은 게이지).
  const re = schema.rules?.randomEvents;
  const gauges = re ? gaugeMod.streams(schema) : [];   // 줄기 여럿 (v1.70.0) — 첫째가 본 줄기. 하나뿐이면 전과 글자까지 같다
  const tcfgR = gauges.length ? timeConfig(schema) : null;
  // 게이지 + 시간 체계면 항목 cooldown도 **날**로 잰다 — 턴으로 재면 같은 사건이 채팅 속도만큼 자주 돌아온다
  const nowMin = tcfgR ? Number(state.vars[EPOCH_KEY]) || 0 : null;
  const eligibleNow = (stream) => randomEligible(schema, state, stream); // 빨리 가기 미리 보기(v1.28.0)와 같은 한 벌
  // weight 비례로 하나 뽑는다 — 두 방식이 같은 한 벌을 쓴다 (옛 방식의 굴림 순서 그대로: 합계가 0보다 클 때만 rng 한 알)
  const pickOne = (eligible) => {
    const total = eligible.reduce((sum, e) => sum + (e.weight ?? 1), 0);
    if (!(total > 0)) return null;
    let roll = rng() * total;
    for (const ev of eligible) {
      roll -= ev.weight ?? 1;
      if (roll <= 0) return ev;
    }
    return null;
  };
  const fireEv = (ev) => {
    let checkResult = null;
    if (ev.check && checkById[ev.check]) checkResult = rollCheck(schema, state, checkById[ev.check], rng, changeLog);
    applySets(schema, state, ev.effects, rng, changeLog, `random:${ev.id}`);
    if (ev.notify) state.meta.pendingNotifies.push(fillText(schema, state, ev.notify));
    if (checkResult) {
      state.meta.pendingNotifies.push(checkResult.line);
      if (checkResult.inject) state.meta.pendingNotifies.push(checkResult.inject);
    }
    if (Array.isArray(ev.choices) && ev.choices.length) {
      state.meta.pendingChoice = { id: ev.id, turn: state.meta.turn };
      state.meta.pendingChoicePick = null;
    }
    triggerLive(schema, state, ev); // (v1.8.0) 위 7과 같은 깃발
    state.meta.eventLastFired[ev.id] = state.meta.turn;
    if (tcfgR) (state.meta.eventLastAt = state.meta.eventLastAt || {})[ev.id] = nowMin;
    firedEvents.push(ev.id);
  };
  if (gauges.length) {
    // 한 턴에 하나만 · 줄기가 달라도 gap만큼 띄운다 — 걸리면 찬 채 기다린다 (v1.70.0)
    const gap = gaugeMod.gapOf(schema), clock = tcfgR ? nowMin / MIN_PER_DAY : state.meta.turn;
    let busy = gap > 0 && state.meta.reLast != null && clock - state.meta.reLast < gap && clock >= state.meta.reLast;
    // 방금 터진 줄기가 맨 뒤 — 빨리 차는 줄기가 늘 먼저 터져 나머지가 끝내 못 오는 일을 막는다
    const order = gauges.length > 1 && state.meta.reLastId != null ? [...gauges].sort((a, b) => (a.id === state.meta.reLastId) - (b.id === state.meta.reLastId)) : gauges;
    if (rng) for (const { keys: { G: GK, C: CK, N: NK }, cfg: gcfg, id: sid, ff } of order) {
      if (!ff && state.meta.ffRan?.days > 0) continue;   // ⏩로 건너뛴 날은 안 센다 — 이 줄기는 그대로 멈춰 있는다
      // 사건 게이지 — 식힘(re_cool) 중엔 안 차고, 후보가 하나도 없으면 안 찬다(막힌 동안 채워 두었다가 풀리자마자 터뜨리지 않게).
      // 100이면 하나 터뜨리고 0으로, 식힘을 건다. 원장엔 안 남긴다 — 보이지 않는 게 요점이다.
      const { GAUGE_MAX: GMAX } = gaugeMod;
      const days = tcfgR ? (Number(state.vars[TURN_MIN_KEY]) || 0) / MIN_PER_DAY : 1;
      const eligible = eligibleNow(sid);
      // 식힘이 이번 턴 도중에 끝나면 남은 날만큼은 찬다 — "닷새 뒤" 한 턴이 식힘 사흘에 통째로 먹히지 않게
      let cool = Number(state.vars[CK]) || 0, fillDays = days;
      const cooling = cool > 0;
      if (cooling) {
        const used = Math.min(cool, days);
        cool = gaugeMod.tidy(cool - used);
        state.vars[CK] = cool;
        fillDays = days - used;
      }
      if (!(cool > 0) && eligible.length) {
        const add = gaugeMod.fillAmount(gcfg, makeLookup(schema, state.vars), fillDays, rng, !cooling);
        if (add > 0) state.vars[GK] = gaugeMod.tidy(Math.min(GMAX, (Number(state.vars[GK]) || 0) + add));
      }
      // 징조 (v1.14.1) — 선(omenAt)을 넘으면 다음 사건을 미리 하나 뽑아 둔다(re_next). 그새 못 오게 됐거나(조건·쿨다운) 게이지가
      // 선 아래로 내려가면(서사의 { gauge: -N }) 거둔다. 뽑아 둔 사건의 omen 글이 메인 프롬프트에 징후로 깔린다(3.5.8).
      const g = Number(state.vars[GK]) || 0;
      let next = typeof state.vars[NK] === 'string' ? state.vars[NK] : '';
      let nextEv = next ? eligible.find((e) => e.id === next) || null : null;
      // 뽑아 둔 사건이 그새 후보에서 빠졌으면(조건·쿨다운) 이번 턴엔 **안 터뜨린다** (v1.14.12) — 전엔 딴 사건이 징조 없이
      // 터졌다(징조를 깔아 놓고 다른 일이 벌어지면 서사가 어긋난다). 징조를 새로 뽑아 한 턴 깔고 다음 턴에 터뜨린다.
      // 게이지는 가득 찬 채 기다린다(채움은 상한에서 멈춘다).
      const dropped = !!(next && !nextEv && gcfg.omenAt != null && g >= gcfg.omenAt);
      if (next && (!nextEv || gcfg.omenAt == null || g < gcfg.omenAt)) { state.vars[NK] = ''; next = ''; nextEv = null; }
      if (!(cool > 0) && eligible.length && g >= GMAX && !dropped && !busy) {
        // 비우고 나서 터뜨린다 — 터진 사건의 효과가 { gauge: +N }(여진)이면 다음 게이지에 얹혀야 한다
        const ev = nextEv || pickOne(eligible);
        if (ev) {
          state.vars[GK] = 0;
          state.vars[NK] = '';
          fireEv(ev);
          state.vars[CK] = gcfg.cooldown;
          if (gauges.length > 1) { busy = true; state.meta.reLast = clock; state.meta.reLastId = sid; }
        }
      } else if (!next && gcfg.omenAt != null && !(cool > 0) && eligible.length && g >= gcfg.omenAt) {
        const ev = pickOne(eligible);
        if (ev) state.vars[NK] = ev.id;
      }
    }
  } else if (re) {
    // 옛 방식 — 발동 확률은 숫자 또는 식 (v0.89.1). 식이면 지금 상태로 평가한다: 난이도 변수(hardship 등)를
    // 읽게 짜면 프리셋이 초기값 하나만 바꿔도 사건 빈도가 따라 움직인다 — "난이도로 조절할 값은
    // 변수로 빼고 수식이 읽게 한다" 원칙의 마지막 조각 (chancePerTurn만 상수로 남아 있었다).
    // 깨진 식은 0으로 낮춘다 (검증이 미리 잡는다 — 여기서 던지면 턴 전체가 죽는다).
    let reChance = 0;
    if (typeof re.chancePerTurn === 'string') {
      try { reChance = Number(evaluate(re.chancePerTurn, makeLookup(schema, state.vars), null)); } catch { reChance = 0; }
      reChance = isFinite(reChance) ? Math.max(0, Math.min(1, reChance)) : 0;
    } else reChance = re.chancePerTurn ?? 0;
    if (rng && rng() < reChance) { const ev = pickOne(eligibleNow()); if (ev) fireEv(ev); }
  }

  // 8.5 시나리오 막 전환 (v0.90) — 이번 턴을 현재 막에 얹고, 다음 막의 해금을 본다.
  // 이벤트(⑦·⑧) 뒤라 이번 턴 이벤트가 세운 변수를 해금 조건이 바로 읽는다.
  // 전환은 턴당 한 막 — 조건이 여러 막을 한 번에 넘겨도 페이스는 막 단위로 걷는다
  // (scenarioTransition이 다음 막 하나만 보고, 여기는 한 번만 부른다).
  const scnCfg = scenarioConfig(schema);
  if (scnCfg) {
    state.vars[SCN_TURNS] = (Number(state.vars[SCN_TURNS]) || 0) + 1;
    const tr = scenarioTransition(schema, state.vars, makeLookup(schema, state.vars));
    if (tr) {
      const fromAct = scnCfg.acts[currentActIndex(scnCfg, state.vars)];
      state.vars[SCN_IDX] = tr.toIndex;
      state.vars[SCN_TURNS] = 0;
      // 전환 자체를 원장에 남긴다 (v0.93) — id는 변수가 아니라 시나리오 라벨이다.
      // 하이라이트 카드(📖)·변화 로그·보조 AI 원장(lastChanges)이 전부 이 한 줄에서 그려진다.
      changeLog.push({ id: scnCfg.label || '이야기', from: fromAct.label || fromAct.id,
        to: tr.act.label || tr.act.id, source: `scenario:${tr.act.id}` });
      applySets(schema, state, tr.act.onEnter, rng, changeLog, `scenario:${tr.act.id}`);
      if (tr.act.notify) state.meta.pendingNotifies.push(tr.act.notify);
      firedEvents.push(`scenario:${tr.act.id}`); // 진단·로그가 이벤트와 같은 창구로 본다
    }
  }

  // 8.55 무대 뒤 (v1.12.0) — 진영 시계를 작중 시간만큼 흘리고, 넘은 문턱을 연다. 막 전환(8.5) 뒤라 막이 읽히고,
  // 비밀(8.6) 앞이라 비밀의 여는 조건이 이번 턴 표면화(fr_·frs_·결과 플래그)를 바로 읽는다.
  // 시간 체계가 있으면 흐른 시간(turn_min, 8.9에서 소진)만큼 — 대화만 한 턴은 0, "한 달 뒤"는 한 달치. 없으면 턴당.
  {
    const tcfgF = timeConfig(schema);
    const days = tcfgF ? (Number(state.vars[TURN_MIN_KEY]) || 0) / MIN_PER_DAY : null;
    for (const r of frontMod.advanceFronts(schema, state.vars, makeLookup(schema, state.vars), days, () => makeLookup(schema, state.vars))) {
      const f = r.front, src = frontMod.SOURCE_PREFIX + f.id;
      if (r.tick) changeLog.push({ id: frontMod.frKey(f.id), from: r.from, to: r.to, source: src });
      for (const { index, stage } of r.stages) {
        changeLog.push({ id: '무대 뒤', from: null, to: `${f.label || f.about || f.id} ${index + 1}/${f.stages.length}단계`, source: src });
        applySets(schema, state, stage.effects, rng, changeLog, src);
        if (stage.surface) state.meta.pendingNotifies.push(renderTemplate(stage.surface, makeLookup(schema, state.vars)));
        firedEvents.push(`${src}:${index}`); // 진단·로그가 이벤트와 같은 창구로 본다
      }
    }
  }

  // 8.6 비밀 단계 열기 (v1.10.0) — 이벤트(⑦·⑧)·막 전환(8.5) 뒤라 이번 턴이 세운 변수·막을 조건이 바로 읽는다.
  // 참인 가장 높은 단계까지 한 번에 연다 (편지를 찾았으면 낌새 단계는 지나갔다). 열린 건 안 내려간다.
  // 전환은 원장(changeLog)에 남긴다 — 하이라이트 카드(🔓)·변화 로그·보조 원장이 한 줄에서 그려진다 (시나리오와 같은 길).
  // ⚠ 원장에 남기는 것은 라벨·단계 번호뿐 — 내용(text)은 여기서도 안 샌다 (원장은 보조 AI에게도 간다).
  {
    const lookupS = makeLookup(schema, state.vars);
    for (const tr of secretMod.advanceSecrets(schema, state.vars, lookupS, () => makeLookup(schema, state.vars))) {
      const s = tr.secret;
      changeLog.push({ id: s.label || s.about || s.id, from: tr.from < 0 ? '아직' : `${tr.from + 1}단계`,
        to: `${tr.to + 1}/${s.tiers.length}단계`, source: `secret:${s.id}` });
      for (const n of tr.notifies) state.meta.pendingNotifies.push(n);
      firedEvents.push(`secret:${s.id}`); // 진단·로그가 이벤트와 같은 창구로 본다
      // 단계별 키도 — 진단의 "긴 판이면 열리나" 재확인은 어느 단계가 열렸는지를 알아야 한다 (1단계 낌새는 첫 턴에 늘 열린다)
      for (let k = tr.from + 1; k <= tr.to; k++) firedEvents.push(`secret:${s.id}:${k}`);
    }
  }

  // 8.9 이번 정산에서 흐른 시간(turn_min) 소진 (v1.9.11) — onTurn·이벤트가 다 읽었다. 다음 전송부터 다시 쌓인다.
  if (typeof state.vars[TURN_MIN_KEY] === 'number' && state.vars[TURN_MIN_KEY] !== 0) state.vars[TURN_MIN_KEY] = 0;

  // 8.92 지도 발자취 (v1.23.0) — 위치 변수가 지도의 장소·구역을 가리키면 그 이름을 발자취 목록(seenVar)에 적는다.
  // 이벤트·액션이 옮긴 위치까지 다 끝난 뒤, 체크포인트 저장보다 먼저 (저장이 그 턴의 발자취를 담는다). 보조가 아니라 시스템이 적는다.
  {
    const seenId = schema.map?.seenVar;
    const from = seenId ? state.vars[seenId] : undefined;
    if (mapMod.recordVisit(schema, state, makeLookup)) changeLog.push({ id: seenId, from, to: state.vars[seenId], source: 'map' });
  }

  // 8.94 동적 시트 메모 (v1.27.0) — 이번 턴에 본 시트 것만. 되감기(8.95)보다 **먼저**: 응답 단계 되감기면 그 턴 메모도
  // 지워진 시간선과 같이 비워진다(전엔 되감은 뒤에 들어가 다음 갱신 재료로 남았다 — 최종 검토). 전송 단계 되감기의 응답은 새 시간선이라 남는다
  if (state.sheets && sheetNotes) {
    const T = state.meta.turn;
    sheetMod.addNotes(state, sheetNotes, T, Object.keys(state.sheets.seen || {}).filter((id) => state.sheets.seen[id] === T));
  }

  // 8.945 관계 단계 (v1.67.0) — 둘만의 장면이 끝났다. 단계를 올리고 카드를 마지막 쪽에. 업적보다 먼저(업적이 새 단계를 읽는다)
  if (state.bonds && !isSetupPending(schema, state)) { const card = bondMod.endScene(schema, state, changeLog); if (card && state.papers) state.papers.now = [...state.papers.now, { ...card, p: 1 }].slice(-paperMod.CAPS.NOW); }

  if (state.papers && !isSetupPending(schema, state)) paperMod.takeLetters(schema, state, pinText);   // 손편지 (v1.73.0) — 이번 답에서 거둔다. 새 부탁(아래 earn)보다 먼저

  if (state.gazette && !isSetupPending(schema, state)) gazMod.take(schema, state, gazette);   // 주간 신문 (v1.74.0) — 이번 보조 답의 원고. 새 호(아래 earn)보다 먼저

  // 8.946 업적 (v1.63.0) — 되감기보다 먼저. 되감기면 변수가 되돌아가 「처음 쓰러졌다」 같은 것을 못 본다. 이번 글의 마지막 쪽에 뜬다
  for (const a of earn(schema, state, 'out', changeLog)) firedEvents.push(`ach:${a.id}`);

  // 8.95 체크포인트 (v1.11.0) — 이벤트·막 전환·비밀까지 다 끝난 뒤. 막 onEnter의 저장이 그 턴의 전환·진입 효과·열린 비밀까지 담고,
  // 게임오버 이벤트의 되감기가 이번 턴에 벌어진 모든 것을 되돌린다. 안내는 다음 전송에 (통지).
  for (const line of flushCheckpoints(schema, state, changeLog)) state.meta.pendingNotifies.push(line);

  // 8.97 동적 시트 (v1.27.0) — 갱신 시점인지 판정한다(되감은 턴은 건너뜀). 갱신 호출 자체는 어댑터가 응답이 뜬 뒤에 (설계 §10·§13).
  // 시트가 없는 봇은 지울 것만 지운다 (옵트인)
  sheetMod.resolveDue(schema, state, { moment: sheetMoment === true });

  // 8.98 VN 무대 (v1.29.0) — 이번 응답에서 장소가 바뀐 자리. 켠 봇만 자리를 만들고, 매 턴 새로 쓴다(지난 인용이 남지 않게)
  if (vnMod.vnConfig(schema)) state.meta.vnMove = vnMoveOf(schema, sendState, state, moveAt, sceneMoves, sceneStart);

  // 8.99 톡방 알림 (v1.41.0) — 이번 턴이 다 끝난 상태로 조건을 본다. 숫자는 이때 값으로 굳는다
  if (msgrMod.msgrConfig(schema)) noteTalk(schema, changeLog, msgrMod.runNotices(schema, state));

  // 9. 턴 카운터
  state.meta.turn += 1;
  for (const why of state.meta.exprFails || []) rejected.push({ id: '식 오류', why });
  delete state.meta.exprFails;

  // 이번 사이클의 원장을 새로 쓴다 (전송 단계 몫은 보조가 이미 봤으니 여기서 교체).
  recordChangeMemo(schema, state, changeLog, false);

  return { state, changeLog, firedEvents, dayClosed, rejected };
}

// ── 액션 토글 ───────────────────────────────────────────────

function toggleAction(schema, prevState, actionId) {
  const state = reconcileState(schema, clone(prevState));
  const action = (schema.actions || []).find((a) => a.id === actionId);
  if (!action) return { state, armed: false, blocked: '알 수 없는 액션' };
  if (action.instant === true) return { state, armed: false, blocked: '누르는 즉시 처리하는 액션 — runInstant로' };
  if (state.meta.armed[actionId]) {
    delete state.meta.armed[actionId];
    if (state.meta.autoArmed) delete state.meta.autoArmed[actionId];   // 손으로 끈 것 — 낱말 창 판정에서 빠진다 (v1.14.12)
    return { state, armed: false };
  }
  const avail = actionAvailability(schema, state, action);
  if (!avail.ok) return { state, armed: false, blocked: avail.reason };
  state.meta.armed[actionId] = true;
  if (state.meta.autoArmed) delete state.meta.autoArmed[actionId];     // 손으로 켠 hold는 낱말이 사라져도 안 끈다
  return { state, armed: true };
}

const DEED = '[한 일] ';
/** 변화 기록에서 변수마다 맨 처음 값 */
const firstFrom = (log) => { const out = {}; for (const c of log) if (!(c.id in out)) out[c.id] = c.from; return out; };
/**
 * 즉시 액션 (v1.31.0, actions[].instant) — 걸어 두지 않고 누르는 자리에서 효과를 낸다. 장부 정리처럼 주사위도 서사도 필요 없는 조작용.
 * 한 일(inject)은 다음 전송에 [한 일] 한 줄로 모인다 — 이벤트가 아니라서 "반드시 드러내라" 규칙을 안 탄다. 같은 글은 한 번만.
 * 난수는 없다(검증이 rand를 막는다). 반환 { state, done, changeLog } | { state(그대로), done:false, blocked }
 */
function runInstant(schema, prevState, actionId) {
  const no = (blocked) => ({ state: prevState, done: false, blocked });
  const action = (schema.actions || []).find((a) => a.id === actionId);
  if (!action || action.instant !== true) return no('즉시 처리하는 액션이 아님');
  const state = reconcileState(schema, clone(prevState));
  const avail = actionAvailability(schema, state, action);
  if (!avail.ok) return no(avail.reason);
  const changeLog = [];
  paperMod.basePapers(schema, state);
  const was = paperMod.wantsPaper(schema, state, action.id) ? { ...state.vars } : null;   // 결과 종이 (v1.64.0) — 누르기 전의 값
  applySets(schema, state, action.effects, null, changeLog, `action:${action.id}`);
  if (was) paperMod.firePapers(schema, state, action.id, was, 'panel');
  noteHands(schema, state, firstFrom(changeLog));
  state.meta.actionLastUsed[action.id] = state.meta.turn;
  if (!(state.meta.did ??= []).includes(action.id)) state.meta.did.push(action.id);   // 다음 전송까지 — 누른 단추를 켜진 채로 보인다 (v1.49.0)
  // 처리한 뒤의 값으로 채운 글 (v1.47.0) — 누구에게 무엇을 건넸는지처럼 화면에서 고른 것을 전한다. 자리표시자가 없으면 글 그대로다
  noteDeed(state, typeof action.inject === 'string' && action.inject.includes('{') ? String(renderTemplate(action.inject, makeLookup(schema, state.vars))).trim() : action.inject);
  if (msgrMod.msgrConfig(schema)) msgrMod.runNotices(schema, state);   // 톡방 알림 (v1.41.0) — 영수증은 그 자리에서
  return { state, done: true, changeLog };
}
/** 방송에 채팅 · 후원을 보낸다 (v1.42.0). 돈을 빼고 합계와 효과를 낸다 — 새 상태를 돌려주고 앞 상태는 안 건드린다 */
function castSend(schema, prevState, payload) {
  const state = reconcileState(schema, clone(prevState)), r = streamMod.post(schema, state, payload);
  if (!r.ok) return { state: prevState, ok: false, why: r.why, changeLog: [] };
  const changeLog = [], g = r.give;
  if (g) applySets(schema, state, [{ set: g.var, expr: `${g.var} - ${r.amount}` }, ...(g.into ? [{ set: g.into, expr: `${g.into} + ${r.amount}` }] : []), ...g.effects], null, changeLog, 'stream:give', { gift: r.amount });
  noteHands(schema, state, firstFrom(changeLog));
  return { state, ok: true, why: '', changeLog };
}
/** 새 톡이 온 방마다 변화 카드 한 장 (v1.41.0) — 정해 둔 방만. 보조 원장에는 안 싣는다 */
function noteTalk(schema, changeLog, rooms) {
  if (!msgrMod.msgrConfig(schema).rooms.length) return;
  for (const r of rooms) {
    const at = changeLog.find((c) => c.source === `msgr:${r.key}`);
    if (at) { at.n += r.n; at.to = `톡 ${at.n}통`; } else changeLog.push({ id: r.name, from: null, to: `톡 ${r.n}통`, n: r.n, source: `msgr:${r.key}` });
  }
}
/** 화면에서 한 일 하나를 다음 전송의 [한 일]에 얹는다 — 즉시 액션과 업그레이드(items[].inject)가 같이 쓴다. 상태를 바로 바꾼다 */
function noteDeed(state, text) {
  if (!text) return;
  const line = DEED + text, list = (state.meta.pendingNotifies ??= []);
  if (!list.includes(line)) list.push(line);
}

// ── ⏩ 빨리 가기 (v1.28.0 주간 일정) ─────────────────────────────
// 설계 docs/design-바이오로이드-타이쿤.md §5.3 · 계획 docs/plans/2026-12-21-주간-일정.md "정한 것".
// 걸면(meta.ff) 다음 전송 1.6단계가 정산날까지 남은 날을 하루씩 하루 닫기 액션으로 닫는다. 'event'만 걸린 채 남고 나머지는 푼다.

/** 요일 이름 — expose 목록과 무관하게 epoch에서 바로 (exposedValues는 expose에 든 이름만 돌려준다 — weekday를 안 보이는 봇도 일정이 돈다) */
function weekdayOf(tcfg, epoch) {
  const e = typeof epoch === 'number' && isFinite(epoch) ? epoch : tcfg.startEpoch;
  return tcfg.weekdays[calendarOf(e, tcfg.calendar).wd];
}

/** 지금 요일 이름 — 시간 체계가 없으면 null */
function weekdayNow(schema, vars) {
  const tcfg = timeConfig(schema);
  return tcfg ? weekdayOf(tcfg, vars[EPOCH_KEY]) : null;
}

/** 멈춤 이름(stopLabel) — 자리표시자를 지금 값으로 채운 글. 안 적었거나 비면 null (부르는 쪽이 식 원문으로) */
function stopWhy(schema, state, ff) {
  if (!ff?.stopLabel) return null;
  return String(renderTemplate(ff.stopLabel, makeLookup(schema, state.vars))).trim() || null;
}

/** 막힌 까닭 (v1.78.0) — 조건이 `까닭변수 == ""` 하나뿐이면 그 변수가 곧 사람이 읽을 까닭이다. 아니면 null (부르는 쪽이 조건을 풀어 쓴다) */
function lockReason(schema, state, when) {
  const id = /^\s*([A-Za-z_]\w*)\s*==\s*(?:""|'')\s*$/.exec(String(when ?? ''))?.[1];
  if (!id) return null;
  try { const v = makeLookup(schema, state.vars)(id); return typeof v === 'string' && v.trim() ? v.trim() : null; } catch { return null; }
}

/** 일하는 요일마다 { day, past, today } — 배정 화면의 차례 */
function weekRows(schema, state, cfg) {
  const days = timeConfig(schema)?.weekdays || [], now = weekdayNow(schema, state.vars);
  return scheduleMod.workDays(cfg, days).map((day) => ({ day, past: scheduleMod.isPastDay(days, cfg.settleDay, day, now), today: day === now }));
}

/** 📅 배정 화면 맨 위의 요일 글 (schedule.dayInfo v1.78.0) — 안 적은 봇은 빈 배열 */
function weekPanel(schema, state) {
  const cfg = scheduleMod.scheduleConfig(schema);
  if (!cfg?.crew?.length || !Object.keys(cfg.dayInfo).length) return [];
  const lk = makeLookup(schema, state.vars);
  return weekRows(schema, state, cfg).map(({ day, ...x }) => ({ day, text: cfg.dayInfo[day] ? String(renderTemplate(cfg.dayInfo[day], lk)).trim() : '', ...x }));
}

/** 📅 패널의 사람 줄 (v1.30.0) — 지금 있는 사람만. off = 이번 주 쉬는 요일, info = 제작자 상태 글을 지금 값으로, week = 요일마다 하는 일(set = 그날만 바꿨다, v1.78.0) */
function crewPanel(schema, state) {
  const cfg = scheduleMod.scheduleConfig(schema);
  if (!cfg?.crew?.length) return [];
  const lk = makeLookup(schema, state.vars), rows = weekRows(schema, state, cfg);
  const weekOf = (m) => {
    if (!m.week) return null;
    const jobs = schema.vars.find((x) => x.id === m.job)?.enum || [], plan = scheduleMod.weekPlan(m, state.vars);
    return rows.map(({ day, ...x }) => { const job = scheduleMod.crewJob(cfg, m, state.vars, day, jobs); return { day, job, set: plan[day] === job, ...x }; });
  };
  const cell = (vid) => {
    const v = schema.vars.find((x) => x.id === vid);
    return v ? { value: String(state.vars[vid] ?? v.init ?? ''), options: [...(v.enum || [])] } : null;
  };
  return cfg.crew.filter((m) => { if (!m.when) return true; try { return truthy(evaluate(m.when, lk, null)); } catch { return false; } })
    .map((m) => ({
      id: m.id, label: m.label, job: cell(m.job), rest: cell(m.rest), today: lk(`today_${m.id}`),
      off: cfg.restDays[String(state.vars[m.rest])] || [], info: m.info ? String(renderTemplate(m.info, lk)).trim() : '', week: weekOf(m), restWord: cfg.restWord,
    }));
}

/** 패널 [⏩ 빨리 가기] — on이면 걸고 아니면 푼다. 못 걸면 blocked = 사유 글 (toggleAction과 같은 모양) */
function armFastForward(schema, prevState, on) {
  const state = reconcileState(schema, clone(prevState));
  if (!on) { delete state.meta.ff; return { state, armed: false }; }
  if (!dayCloseAction(schema)) return { state, armed: false, blocked: '하루 닫기 액션이 없어요 — 빨리 가기는 날마다 그 정산을 돌린다' };
  const cfg = scheduleMod.scheduleConfig(schema);
  const can = scheduleMod.canFastForward(cfg, weekdayNow(schema, state.vars));
  if (!can.ok) return { state, armed: false, blocked: can.reason };
  // 멈춤 조건이 이미 참이면 걸지 않는다 — 걸면 위기 속에서 하루를 더 닫고서야 섰다 (최종 검토)
  const sw = cfg.ff.stopWhen;
  if (sw) {
    let hot;
    try { hot = truthy(evaluate(sw, makeLookup(schema, state.vars), null)); }
    catch (e) { return { state, armed: false, blocked: `멈춤 조건(${sw})을 계산할 수 없어요 — ${e.message}` }; }
    const why = hot ? stopWhy(schema, state, cfg.ff) : null;
    if (hot) return { state, armed: false, blocked: why ? `지금은 건너뛸 수 없어요 — ${why}` : `지금 멈춤 조건(${sw})이 참이라 건너뛸 수 없어요` };
  }
  state.meta.ff = { at: state.meta.turn };
  return { state, armed: true };
}

/** 조건 이벤트의 지금 참·거짓 — 빨리 가기가 "새로 참"을 가리는 기준 (깨진 식은 거짓 — 응답 단계 7과 같음) */
function eventTruth(schema, state) {
  const out = {};
  const evs = schema.rules?.events || [];
  if (!evs.length) return out;
  const lk = makeLookup(schema, state.vars);
  for (const ev of evs) {
    let t = false;
    try { t = truthy(evaluate(ev.when, lk, null)); } catch { t = false; }
    out[ev.id] = t;
  }
  return out;
}

/**
 * 하루 닫기 한 번 — 전송 경로(1단계 버튼과 같은 일): 판정(전투 안무 판정은 건너뜀 — 응답 단계 5.4와 같음) → 효과 →
 * 판정 줄은 이번 프롬프트로 → 그 액션의 시간 고정(set·add) → 시간 소비. 마지막 set 고정을 돌려준다(없으면 null).
 * 액션의 inject는 날마다 되풀이하지 않는다(같은 글이 이미 있으면 건너뜀) — 날 줄과 guide가 그 몫을 한다.
 * perTurn(1턴 = 1일) 봇은 닫기 하나가 하루다 — 턴 틱을 여기서 낸다(출력 단계는 그 턴 틱을 건너뛴다, 5.5).
 */
function closeDayAtSend(schema, state, dc, rng, changeLog, injects) {
  const chk = dc.check ? (schema.checks || []).find((c) => c.id === dc.check) : null;
  const res = chk && !(chk.fight && typeof chk.fight === 'object') ? rollCheck(schema, state, chk, rng, changeLog) : null;
  applySets(schema, state, dc.effects, rng, changeLog, `action:${dc.id}`);
  if (dc.inject && !injects.includes(dc.inject)) injects.push(dc.inject);
  if (res) { injects.push(res.line); if (res.inject) injects.push(res.inject); }
  const tcfg = timeConfig(schema);
  const pins = tcfg ? tcfg.pins.filter((p) => p.action === dc.id) : [];
  const setPin = applyTimePins(schema, state, pins, changeLog, 'timePin');
  consumeTimeSkips(schema, state, changeLog, { perTurnTick: true });
  return setPin || null;
}

/** 하루 닫기 한 번의 변화 — 숫자 변수의 처음→끝 증감 (시간 키·흐른 분은 뺀다). report를 주면 그 변수만 그 차례로 */
function dayDeltas(schema, changes, report = null, quiet = new Set()) {
  const byId = Object.fromEntries((schema.vars || []).map((v) => [v.id, v]));
  const skip = new Set([EPOCH_KEY, SKIP_DAY, SKIP_MIN, TURN_MIN_KEY]);
  const first = new Map();
  const last = new Map();
  for (const c of changes) {
    const v = byId[c.id];
    if (!v || (quiet.has(c.id) && !report) || skip.has(c.id) || (v.type !== 'int' && v.type !== 'float')) continue;
    if (!first.has(c.id)) first.set(c.id, Number(c.from));
    last.set(c.id, Number(c.to));
  }
  return (report ? report.filter((id) => first.has(id)) : [...first.keys()])
    .map((id) => ({ label: byId[id].label || id, delta: last.get(id) - first.get(id) }))
    .filter((d) => Number.isFinite(d.delta) && d.delta !== 0);
}

/**
 * 랜덤 사건 후보 — 지금 터질 수 있는 표 항목 (응답 단계 8과 빨리 가기 미리 보기가 같은 한 벌을 쓴다, v1.28.0에서 꺼냄).
 * 갈림길이 걸려 있으면 랜덤 갈림길은 빠진다(동시 1개). 게이지 + 시간 체계면 항목 cooldown은 날로 잰다.
 */
function randomEligible(schema, state, stream = null) {
  const re = schema.rules?.randomEvents;
  if (!re) return [];
  const tcfgR = gaugeMod.gaugeConfig(schema) ? timeConfig(schema) : null;
  const nowMin = tcfgR ? Number(state.vars[EPOCH_KEY]) || 0 : null;
  return (re.table || []).filter((ev) => {
    if (stream != null && gaugeMod.streamIdOf(schema, ev) !== stream) return false;   // 그 줄기의 표만 (v1.70.0)
    if (Array.isArray(ev.choices) && ev.choices.length && state.meta.pendingChoice) return false;
    if (ev.cooldown != null) {
      if (tcfgR) {
        const at = state.meta.eventLastAt?.[ev.id];
        if (at != null && (nowMin - at) / MIN_PER_DAY < ev.cooldown) return false;
      } else {
        const last = state.meta.eventLastFired[ev.id];
        if (last != null && state.meta.turn - last < ev.cooldown) return false;
      }
    }
    if (ev.when) {
      const lookup = makeLookup(schema, state.vars);
      try { if (!truthy(evaluate(ev.when, lookup, null))) return false; } catch (e) { failLine(state, `랜덤 이벤트 ${ev.id}`, e); return false; }
    }
    return true;
  });
}

/**
 * 지금 서면 이 턴 출력 단계가 사건을 터뜨리나 (빨리 가기 한 바퀴의 맨 앞). 터뜨리지 않고 보기만 한다 — 여기서 서면 출력 단계가 지금처럼 터뜨린다.
 * - 조건 이벤트: when이 **새로 참**이 되면. 기준(ctx.prevTruth)은 전송에 들어온 상태 = 직전 출력 단계가 본 상태 — 1단계 버튼·1.5 소비가
 *   이미 넘긴 날의 사건도 잡는다(최종 검토). 응답 단계 7과 같은 거르기(터진 once·걸린 갈림길).
 * - 사건 게이지: 이번 전송에 흐른 시간만큼 차면 100에 닿나 — 출력 단계가 이 턴에 채울 양과 같은 셈(흔들림 없는 평균 predictFill),
 *   식힘 날은 먼저 뺀다. 전엔 "오늘 하루를 더"를 얹어 하루 일찍 섰고, 출력은 그만큼 안 채워 사건이 안 터진 채 멈춤만 되풀이됐다(최종 검토).
 *   옛 chancePerTurn은 못 본다.
 */
function predictEventDay(schema, state, ctx) {
  let hit = false;
  const now = eventTruth(schema, state);
  for (const ev of schema.rules?.events || []) {
    const fresh = now[ev.id] && !ctx.prevTruth[ev.id];
    ctx.prevTruth[ev.id] = now[ev.id];
    if (!fresh) continue;
    if (ev.once && state.meta.firedOnce[ev.id]) continue;
    if (Array.isArray(ev.choices) && ev.choices.length && state.meta.pendingChoice) continue;
    hit = true;
  }
  const timed = timeConfig(schema), gap = gaugeMod.gapOf(schema), clock = timed ? (Number(state.vars[EPOCH_KEY]) || 0) / MIN_PER_DAY : state.meta.turn;
  const busy = gap > 0 && state.meta.reLast != null && clock - state.meta.reLast < gap && clock >= state.meta.reLast;   // 출력 단계와 같은 셈 — 띄우는 동안에는 안 터진다
  for (const { id, keys, cfg, ff } of gaugeMod.streams(schema)) {
    if (hit || busy) break;
    if (!ff || !randomEligible(schema, state, id).length) continue;   // 건너뛴 날을 안 세는 줄기는 멈추게도 안 한다 (v1.70.0)
    const days = timed ? (Number(state.vars[TURN_MIN_KEY]) || 0) / MIN_PER_DAY : 1;
    const cool = Number(state.vars[keys.C]) || 0;
    const g = Number(state.vars[keys.G]) || 0;
    const add = gaugeMod.predictFill(cfg, makeLookup(schema, state.vars), Math.max(0, days - cool), !(cool > 0));
    if (g + add >= gaugeMod.GAUGE_MAX) hit = true;
  }
  return hit;
}

// 새벽(이 시각 전)에 시작한 닫기는 같은 요일에 끝나도 된다 — 지난밤의 잠이다 (수 02:00 → 수 07:00). 낮에 시작한 닫기가 같은 요일에 끝나면 하루를 못 넘긴 것
const FF_NIGHT_END_HOUR = 5;

/**
 * 빨리 가기 한 번 (전송 1.6). 바퀴마다: stopWhen 참 → crisis(닫기 전에 — 위기 속에서 하루를 더 닫지 않는다) · 정산날 → settle ·
 * 상한 → max · 사건 날 → event(정산 안 하고 선다, 걸린 채 + 다음 전송은 사건 턴) · 하루 닫기 when 거짓 → gate ·
 * 닫기 — 하루가 안 넘어갔으면(epoch 정지, 또는 낮에 시작해 같은 요일) 그 닫기를 되돌리고 stuck.
 * 식이 실행 중에 던지면(검증은 통과하는 타입 오류) stopWhen → crisis, 하루 닫기 when → gate — 전송을 죽이지 않는다.
 * @param opts.entryTruth 전송에 들어온 상태의 조건 이벤트 참·거짓(eventTruth) — "새로 참"의 기준
 * @param opts.ticks 반복 전에 이미 낸 perTurn 틱 수(1단계 버튼이 닫은 오늘 몫) — 결과 ticks에 더한다
 * @param opts.marks 닫은 날마다 { day, start, end }(변화 로그 구간)를 받아 갈 배열 — 보조 원장이 날마다 한 줄로 싣는다
 * @returns {{ days: number, stop: string, from: string|null, to: string|null, ticks?: number }} — ticks는 perTurn 봇에서 반복이 낸
 *   턴 틱 수(0이면 키 없음). 있으면 출력 단계가 그 턴 틱을 건너뛴다(날짜는 반복이 이미 넘겼다)
 */
function runFastForward(schema, state, rng, changeLog, injects, { entryTruth = null, ticks = 0, marks = null } = {}) {
  const cfg = scheduleMod.scheduleConfig(schema);
  const dc = dayCloseAction(schema);
  const from = weekdayNow(schema, state.vars);
  const res = { days: 0, stop: 'gate', from, to: from };
  const tcfg = timeConfig(schema);
  if (!cfg || !cfg.ff || !cfg.settleDay || !dc || !tcfg) {
    delete state.meta.ff;
    injects.push(scheduleMod.stopLine('gate', from, cfg && cfg.ff, 0));
    if (ticks) res.ticks = ticks;
    return res;
  }
  const perTurn = tcfg.advance === 'perTurn';
  const lines = [];
  const ctx = { prevTruth: { ...(entryTruth || eventTruth(schema, state)) } };
  const holds = (src) => { try { return truthy(evaluate(src, makeLookup(schema, state.vars), null)); } catch { return null; } };
  let lastSetPin = null;
  let stop;
  for (;;) {
    const today = weekdayNow(schema, state.vars);
    if (cfg.ff.stopWhen && holds(cfg.ff.stopWhen) !== false) { stop = 'crisis'; break; }   // 던지면(null)도 선다
    if (today === cfg.settleDay) { stop = 'settle'; break; }
    if (res.days >= scheduleMod.FF_MAX_DAYS) { stop = 'max'; break; }
    if (predictEventDay(schema, state, ctx)) { stop = 'event'; break; }
    if (dc.when && holds(dc.when) !== true) { stop = 'gate'; break; }
    const feast = schema.calendar ? String(makeLookup(schema, state.vars)('day_name') ?? '') : '';   // 그날이 명절이면 보고 줄에 이름을 (v1.65.0)
    const job = cfg.crew?.length ? String(makeLookup(schema, state.vars)('today_job')) : scheduleMod.todayJob(cfg, state.vars, today);
    const snap = clone(state);
    const mark = changeLog.length, imark = injects.length;
    const epoch0 = state.vars[EPOCH_KEY];
    const night = calendarOf(epoch0, tcfg.calendar).h < FF_NIGHT_END_HOUR;
    const sp = closeDayAtSend(schema, state, dc, rng, changeLog, injects);
    if (!(state.vars[EPOCH_KEY] > epoch0) || (!night && weekdayNow(schema, state.vars) === today)) {
      // 하루를 못 넘긴 닫기 — 되돌린다 (같은 요일을 또 정산하지 않게: 잠 8시간 set 고정이면 목을 세 번 닫았다).
      // 제자리로 되돌린다 — state.meta·state.vars의 정체가 바뀌면 부르는 쪽이 먼저 잡은 참조(state.meta.ffRan = …)가 옛 객체에 쓴다
      for (const k of Object.keys(state)) if (!(k in snap)) delete state[k];
      for (const [k, v] of Object.entries(snap)) {
        const cur = state[k];
        if (v && typeof v === 'object' && !Array.isArray(v) && cur && typeof cur === 'object' && !Array.isArray(cur)) {
          for (const kk of Object.keys(cur)) delete cur[kk];
          Object.assign(cur, v);
        } else state[k] = v;
      }
      changeLog.length = mark;
      injects.length = imark;
      stop = 'stuck';
      break;
    }
    if (sp) lastSetPin = sp;
    if (perTurn) ticks++;
    res.days++;
    if (marks) marks.push({ day: today, start: mark, end: changeLog.length });
    lines.push(scheduleMod.dayLine(feast ? `${today} · ${feast}` : today, job, dayDeltas(schema, changeLog.slice(mark), cfg.ff.report, quietIds(schema, state.vars)), !!cfg.ff.report));
  }
  res.stop = stop;
  res.to = weekdayNow(schema, state.vars);
  if (ticks) res.ticks = ticks;
  if (stop === 'event') state.meta.ff.hold = true;   // 사건 소식은 다음 전송에 실린다 — 그 전송은 사건 턴(1.6이 쉰다)
  else delete state.meta.ff;
  // 정산날에 건 채 남아 있던 경우(첫 바퀴가 정산날) — 아무것도 안 하고 푼다
  if (res.days === 0 && stop === 'settle') return res;
  if (res.days) injects.push(scheduleMod.headLine(from, res.to, res.days));
  injects.push(...lines, scheduleMod.stopLine(stop, res.to, cfg.ff, res.days, stop === 'crisis' ? stopWhy(schema, state, cfg.ff) : null));
  if (res.days) {
    // 제작자 guide는 정산날까지 간 턴 것 — 도중에 서면 멈춘 날 아침 장면으로 (기본 guide가 "정산날 아침"을 말해 멈춤 줄과 어긋났다)
    injects.push(stop === 'settle' ? cfg.ff.guide : scheduleMod.pauseGuideLine(res.to));
    // 날짜는 반복이 정했다 — 하루 닫기가 이번 전송에 돈 것으로 치고(유령 밤 빗장·쿨다운) 보조의 skip_min 창구를 닫는다
    state.meta.firedThisSend[dc.id] = true;
    state.meta.actionLastUsed[dc.id] = state.meta.turn;
    state.meta.timePin = lastSetPin ? { min: lastSetPin.min, label: lastSetPin.label || lastSetPin.action } : { min: 0, label: '빨리 가기' };
  }
  return res;
}

// ── 낱말 자동 무장 (v1.7.7) — 유저 글에 액션의 keywords가 있으면 버튼을 안 눌러도 그 턴에 무장 ──
// 판정(채집·조합·납품·교전)은 버튼이 유일한 통로였다 — "버튼 안 누르면 서사로만 지나가 주사위가 안 구른다"
// (아틀리에 실기). 유저가 글로 의도를 밝히면 그게 곧 버튼이다. 이미 무장이면 손대지 않고(끄지 않는다),
// when·쿨다운은 toggleAction이 그대로 본다 — 조건 미충족이면 skipped에 이유가 남는다.
// hold 모드 (v1.14.12) — 로어북 스캔 깊이처럼 **최근 메시지 창**(이번 글 + 앞 4개) 안에 낱말이 있는 동안만 켜 둔다. 창에서 낱말이
// 사라지면 끈다(released). 전엔 단어가 한 번 스치면 유저 모르게 끌 때까지 켜져 있었다. 버튼·명령으로 켠 hold는 건드리지 않는다
// (낱말로 켠 것만 meta.autoArmed에 적는다). 켜는 쪽은 여전히 이번 글만 본다 — 손으로 끈 직후 옛 글의 낱말로 도로 켜지지 않게.
// 창을 모르면(opts.recent 없음 — 채팅을 못 읽은 어댑터·진단) 끄지 않는다.
const HOLD_KEYWORD_DEPTH = 5;
function autoArmActions(schema, prevState, text, opts = {}) {
  const acts = (schema?.actions || []).filter((a) => a && Array.isArray(a.keywords) && a.keywords.length);
  const t = String(text || '');
  const recent = Array.isArray(opts.recent) ? opts.recent.slice(-(HOLD_KEYWORD_DEPTH - 1)).map((x) => String(x || '')) : null;
  const auto = prevState?.meta?.autoArmed || {};
  const liveAuto = !!recent && acts.some((a) => a.mode === 'hold' && auto[a.id] && prevState?.meta?.armed?.[a.id]);
  if (!acts.length || (!t.trim() && !liveAuto)) return { state: prevState, armed: [], skipped: [], released: [] };
  const hit = (a, str) => a.keywords.some((k) => k && str.includes(String(k)));
  let state = prevState;
  const armed = [], skipped = [], released = [];
  for (const a of acts) {
    const isHold = a.mode === 'hold';
    const inNow = hit(a, t);
    if (state.meta?.armed?.[a.id]) {
      if (isHold && state.meta.autoArmed?.[a.id] && !inNow && recent && !recent.some((m) => hit(a, m))) {
        state = toggleAction(schema, state, a.id).state;   // 켜져 있으니 끈다 (autoArmed도 같이 지운다)
        released.push(a.id);
      }
      continue;
    }
    if (!inNow) continue;
    const r = toggleAction(schema, state, a.id);
    if (r.armed) {
      state = r.state;
      if (isHold) state.meta.autoArmed = { ...(state.meta.autoArmed || {}), [a.id]: true };
      armed.push(a.id);
    } else skipped.push({ id: a.id, reason: r.blocked || '?' });
  }
  return { state, armed, skipped, released };
}

function actionAvailability(schema, state, action) {
  if (action.cooldown != null) {
    const last = state.meta.actionLastUsed[action.id];
    if (last != null && state.meta.turn - last < action.cooldown) {
      return { ok: false, reason: `쿨다운 (${action.cooldown - (state.meta.turn - last)}턴 남음)` };
    }
  }
  if (action.when) {
    const lookup = makeLookup(schema, state.vars);
    try { if (!truthy(evaluate(action.when, lookup, null))) return { ok: false, reason: '조건 미충족' }; } catch (e) { return { ok: false, reason: `조건식 오류 — ${e.message}` }; }
  }
  return { ok: true };
}

// ── 템플릿 & 보조 모델 프롬프트 ─────────────────────────────

/**
 * 이 목록의 expire 식이 지금 가리키는 값 — 항목의 `@D`와 같은 단위의 "현재".
 * 규칙이 없거나 평가가 안 되면 null (기한을 남은 값으로 환산할 수 없다는 뜻).
 */
function listClockNow(schema, state, listId) {
  const rule = (schema?.rules?.onTurn || []).find((r) => r && r.list === listId && r.expire);
  if (!rule) return null;
  try {
    const v = Number(evaluate(rule.expire, makeLookup(schema, state.vars), null));
    return isFinite(v) ? v : null;
  } catch { return null; }
}

/** 한 번 그리는 동안 목록마다 식을 한 번만 굴린다 (상태창은 같은 목록을 여러 칸에 꽂는다) */
function dueClock(schema, state) {
  const cache = new Map();
  return (id) => {
    if (!cache.has(id)) cache.set(id, listClockNow(schema, state, id));
    return cache.get(id);
  };
}

// 낱말 끝까지 먹는다 — 제작자가 '바크 @3일'처럼 단위를 붙여 쓰면 숫자만 떼었을 때 '바크 일'이
// 남는다 (party의 rosterName도 ' @'부터 끝까지 턴다). 기한을 **읽는** 규칙은 itemExpiry 그대로다
const DUE_TAG = /@[+-]?\d+(?:\.\d+)?\S*/g;

/**
 * 화면·프롬프트에 나가는 항목 글자 — 기한 `@450`을 남은 일수 `(3일)`로 환산한다 (v1.7.1).
 *
 * `@D`는 "끝나는 시점"(절대 경과값)이라 저장에는 맞지만 **읽는 쪽에는 아무 뜻이 없다.**
 * 유저는 상태창에서 `집중 +2 @450`을 봤고, 메인 모델은 `퀘스트 @455`를 받아 며칠 남았는지
 * 알 길이 없었다 (얼헌 `진행 중 퀘스트: {quests}`).
 *
 * - `@+N` = 아직 안 굳은 상대 기한 → 그 자체가 "N일 뒤"라 시계 없이 읽힌다
 * - 시계를 모르면(그 목록에 expire 규칙이 없으면) `@D`는 아무 일도 안 하는 죽은 글자 → 떼기만 한다
 *
 * ⚠ 보조 AI 계약표에는 쓰지 않는다 — 목록 remove가 저장된 원문 **완전일치**라
 *   환산된 글자를 보여주면 지우기가 조용히 실패한다.
 */
function dueText(item, now) {
  const raw = String(item);
  const m = raw.match(/@([+-]?\d+(?:\.\d+)?)/);
  if (!m) return raw;
  const body = raw.replace(DUE_TAG, '').replace(/\s{2,}/g, ' ').trim();
  const left = m[1][0] === '+' ? parseFloat(m[1])
    : (now == null ? null : Math.round(parseFloat(m[1]) - now));
  if (left == null) return body || raw;
  const tail = left > 0 ? `(${left}일)` : left === 0 ? '(오늘)' : '(지남)';
  return body ? `${body} ${tail}` : tail;
}

/**
 * @param extras 수식이 아니라 미리 만들어 둔 조각 (예: {commands}).
 *   변수보다 **먼저** 본다 — 같은 이름의 변수가 있으면 검증이 경고로 잡는다.
 */
// plain: 일반 값(목록 칩·extras 제외)의 마지막 변환 — 상태창 HTML 렌더는 여기로 큰따옴표를
// &quot;로 바꾼다 (v1.6.1). 프롬프트 렌더(지시문·상태 블록)는 기본 항등이라 모델은 원문을 본다.
// dueNow: 목록 id → 그 목록의 기한 시계 (dueClock). 주면 항목의 `@450`이 `(3일)`로 환산된다 (v1.7.1).
/** 조사 (v1.70.0) — 값의 끝소리에 맞춰 붙인다. 이름이 바뀌는 글에서 "아즈키이(가)"가 안 나오게. 빈 값에는 안 붙인다 */
function josa(word, pair) {
  const s = String(word).trimEnd().replace(/["'」』”’)\]]+$/, ''), ch = s.charCodeAt(s.length - 1);
  if (!s) return '';
  const tail = ch >= 0xac00 && ch <= 0xd7a3 ? (ch - 0xac00) % 28 : (/\d/.test(s.at(-1)) ? { 0: 21, 1: 8, 3: 16, 6: 1, 7: 8, 8: 8 }[s.at(-1)] || 0 : 0);   // 숫자는 읽는 소리로(영 일 삼 육 칠 팔). 그 밖의 글자는 받침 없음
  const [a, b] = pair.split('/');
  return (pair === '으로/로' ? tail > 0 && tail !== 8 : tail > 0) ? a : b;   // ㄹ 받침은 '로'
}
function renderTemplate(tpl, lookup, extras = null, plain = (s) => s, dueNow = null) {
  return tpl.replace(/\{([^{}]+)\}/g, (whole, inner, idx, all) => {
    // 리수 CBS({{...}})는 통째로 남긴다 (v0.76). 우리 정규식은 안쪽 한 겹을 무는데,
    // CBS 이름이 우리 변수·시간 노출 이름과 겹치면 값이 치환돼 CBS가 깨진다.
    // (실측: 시간 체계를 켠 봇에서 `{{date}}` → `{3월 12일}`. 겹치지 않는 이름은
    //  evaluate가 던져 우연히 살아남고 있었을 뿐이라, 이름 운에 맡길 수 없다.)
    // 이걸 남겨야 상태창 템플릿에서 `{{img::지도}}` 같은 에셋 참조를 쓸 수 있다.
    if (all[idx - 1] === '{' && all[idx + whole.length] === '}') return whole;
    try {
      let expr = inner.trim();
      if (extras && Object.prototype.hasOwnProperty.call(extras, expr)) return extras[expr];
      let filter = null, filterArg = null;
      // {inventory:tags} → 칩 목록 HTML. {gates:tags:도심권} → 그 문자열을 품은 항목만 (v0.98
      // — 지도 대장처럼 한 목록을 구역별 칸에 나눠 꽂을 때)
      const jo = JOSA_RE.exec(expr); if (jo) { const t = evaluate(jo[1].trim(), lookup, null), s = Array.isArray(t) ? t.join(', ') : String(t); return plain(s + josa(s, jo[2])); }   // {who:이/가} (v1.70.0)
      const m = expr.match(/^(.*?):(tags)(?::(.+))?$/);
      if (m) { expr = m[1].trim(); filter = m[2]; filterArg = m[3]?.trim() || null; }
      const v = evaluate(expr, lookup, null);
      if (filter === 'tags') {
        let arr = Array.isArray(v) ? v : [String(v)];
        // 필터는 **저장된 원문**에 건다 (환산 전) — 걸러내는 낱말이 기한 표기와 무관해야 한다
        if (filterArg) arr = arr.filter((x) => String(x).includes(filterArg));
        // dueNow를 안 준 호출부는 원문 그대로 (기한을 뗄지 말지는 시계를 아는 쪽이 정한다)
        const due = dueNow ? (x) => dueText(x, dueNow(expr)) : String;
        return arr.length
          ? arr.map((x) => `<span class="sim-tag">${escapeHtml(due(x))}</span>`).join('')
          : '<span class="sim-empty">없음</span>';
      }
      if (Array.isArray(v)) {
        const due = dueNow ? (x) => dueText(x, dueNow(expr)) : String;
        return plain(v.length ? v.map(due).join(', ') : '(없음)');
      }
      return plain(String(v));
    } catch {
      return `{${inner}}`;
    }
  });
}

/**
 * 상태창 HTML용 일반 값 변환 — 큰따옴표만 &quot;로 (v1.6.1 실사고: 가호 문구 "그대"를
 * 유저의 대사 강조 정규식이 대사 박스로 감쌌다). 화면 글자는 그대로, 정규식만 못 문다.
 * <>&는 건드리지 않는다 — 제작자가 텍스트 값에 HTML을 심어 쓰는 경우를 깨지 않기 위해.
 */
const quoteSafe = (s) => s.replace(/"/g, '&quot;');

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** 보조 모델에 보낼 프롬프트 생성 (어댑터가 LLM 호출에 사용) */
/** 최근 대화를 보조모델용 한 덩어리 텍스트로. 비면 빈 문자열 (프롬프트에서 통째로 빠진다) */
function formatHistory(msgs) {
  const lines = (msgs || [])
    .filter((m) => m && typeof m.text === 'string' && m.text.trim())
    .map((m) => `${m.role === 'user' ? '유저' : '상대'}: ${m.text.trim()}`);
  return lines.length ? '[앞선 대화 흐름 — 참고용]\n' + lines.join('\n') : '';
}

/**
 * 이번 턴에 실제로 열어 줄 변수만 골라낸다 — 로어북 키워드와 같은 방식이다.
 *
 * ⚠ `updater.allow`에는 조건식(when)을 못 단다. 달아 봐야 소용도 없다 —
 *   "이번 턴에 그 사람이 나왔나"는 변수가 아니라 **서사 원문**에만 있는 정보라서다.
 *   그래서 조건이 아니라 낱말로 건다: `mentions`에 적은 말이 이번 턴 글에 있어야 열린다.
 *   (`mentions: true`면 그 변수의 label을 낱말로 쓴다 — 인물 호감도는 label이 곧 이름이다)
 *
 * 왜 하는가: 인물이 스물여섯이면 매 턴 스물여섯 줄이 나가고, 모델은 그걸 전부
 * "건드려도 되는 것"으로 읽는다. 등장하지도 않은 사람의 호감도가 분위기상 ±1씩 움직이면
 * 상한도 소용이 없다 — 상한은 크기를 막지 빈도를 못 막는다.
 *
 * @param text 이번 턴 서사 + 유저 발화 (+ 배경 대화). 비워 두면 낱말 필터를 거르지 않는다(구버전 호환).
 * @param state 현재 상태 (선택). 주면 whenArmed(액션 잠금) 게이트도 적용한다 —
 *   그 액션이 무장 중이거나 이번 전송에서 발동한 턴에만 열린다. 낱말과 달리 언어 무관·결정적이라
 *   "개인 지갑과 대장간 금고" 같은 이중 장부 상황에서 귀속 오류를 원천 차단한다.
 */
function actionGateOpen(state, ids) {
  const m = state?.meta || {};
  return [].concat(ids).some((id) => (m.armed && m.armed[id]) || (m.firedThisSend && m.firedThisSend[id]));
}

/** 값마다 여닫기 (v1.32.0, allow[].values { "값": "조건식" }) — 적지 않은 값은 늘 열려 있다. 못 재는 식은 닫힌 것으로 (조건 잠금과 같은 규칙) */
function valueOpen(schema, state, allow, value) {
  const t = allow?.values;
  if (!t || typeof t !== 'object' || !Object.prototype.hasOwnProperty.call(t, value)) return true;
  try { return truthy(evaluate(String(t[value]), makeLookup(schema, state?.vars || {}), null)); } catch { return false; }
}

function auxAllowList(schema, text, state = null) {
  let allow = schema.updater?.allow || [];
  // 액션 잠금 — 낱말 필터보다 먼저, 상태만 있으면 텍스트 없이도(브리지 소급 적용) 작동한다
  if (state) allow = allow.filter((a) => !a.whenArmed || actionGateOpen(state, a.whenArmed));
  // 조건 잠금 (v1.14.3) — 변수 상태로 여닫는다. 제보: "낱말은 메인 모델이 그 말을 안 쓰면 끊기고, 비우면 상시 토큰"
  // → 이벤트로 낱말을 흘리게 해 낱말 게이트로 받는 우회를 쓰고 있었다. 위 주석의 "when을 못 단다"는 등장 여부를
  // 변수로 못 재서 낱말을 **대체**할 수 없다는 뜻이고, 상태로 여닫는 건 whenArmed와 같은 결의 결정적 잠금이다.
  // 닫힌 동안 토큰 0. 판정은 보조 호출 직전 상태. 브리지 템플릿(allowAll, state 없음)은 전부 싣고 적용 때 거른다.
  if (state) {
    const lookup = makeLookup(schema, state.vars || {});
    allow = allow.filter((a) => {
      if (typeof a.when !== 'string' || !a.when.trim()) return true;
      try { return truthy(evaluate(a.when, lookup, null)); } catch { return false; } // 검증이 거르지만 방어 — 못 재면 닫힌다
    });
  }
  // 시간 고정 턴 (v1.9.11) — 액션 set 항목이 굳힌 턴엔 보조 추정을 받아도 버리니 창구를 아예 닫는다
  if (state?.meta?.timePin) allow = allow.filter((a) => a.id !== SKIP_MIN && !(state.meta.timePin.day && a.id === SKIP_DAY));
  // ⏩ 빨리 가기 턴 (v1.28.0) — 날짜·시각은 반복이 정했다. 보조의 날 창구도 닫는다(몰아 쓴 서사의 "며칠 뒤"를 또 세지 않게)
  if (state?.meta?.ffRan?.days > 0) allow = allow.filter((a) => a.id !== SKIP_DAY && a.id !== SKIP_MIN);
  // 갈림길 대기 중엔 그 선택지들이 만질 변수만 잠깐 뺀다 — 서사가 결과를 앞질러 굳히는 것을 막는다.
  // 전부 잠그면 선택과 무관한 값(호감도 등)까지 얼어붙으므로, 해당 변수만이다.
  if (state?.meta?.pendingChoice) {
    const ev = pendingChoiceEvent(schema, state);
    const frozen = new Set((ev?.choices || [])
      .flatMap((c) => (c.effects || []).map((f) => f.set ?? f.list)).filter(Boolean));
    if (frozen.size) allow = allow.filter((a) => !frozen.has(a.id));
  }
  if (text == null) return allow;
  const hay = String(text).toLowerCase();
  const varById = Object.fromEntries(schema.vars.map((v) => [v.id, v]));
  const keysOf = (a) => (a.mentions === true ? [varById[a.id]?.label ?? a.id] : [].concat(a.mentions))
    .filter((k) => typeof k === 'string' && k.trim()).map((k) => k.toLowerCase());

  // 이번 글에 실제로 등장한 낱말 전부. 아래 '가려짐' 판정의 재료다.
  const present = [];
  for (const a of allow) {
    if (!a.mentions) continue;
    for (const k of keysOf(a)) if (hay.includes(k)) present.push(k);
  }

  // ⚠ 한국어는 이름이 서로 겹치고("릴리아나" 안에 "리아나"가 있다) 조사가 붙어 단어 경계를 못 쓴다.
  //   그냥 부분일치로 두면 릴리아나가 나올 때마다 리아나 백작까지 열린다.
  //   그래서 **더 긴 낱말에 통째로 가려진 자리는 안 친다.** 걸린 자리가 전부 그렇다면 등장한 게 아니다.
  //   ("리아나 백작이 왔다"는 릴리아나가 없으니 그대로 걸리고, "릴리아나가 왔다"는 가려져 안 걸린다)
  const reallyIn = (k) => {
    const longer = present.filter((o) => o.length > k.length && o.includes(k));
    if (!longer.length) return hay.includes(k);
    for (let i = hay.indexOf(k); i >= 0; i = hay.indexOf(k, i + 1)) {
      const covered = longer.some((o) => {
        for (let j = hay.indexOf(o); j >= 0; j = hay.indexOf(o, j + 1)) {
          if (j <= i && j + o.length >= i + k.length) return true;
        }
        return false;
      });
      if (!covered) return true;   // 가려지지 않은 자리가 하나라도 있으면 진짜 등장이다
    }
    return false;
  };

  // 감지 신고 해제 (v0.74) — 지난 출력이 "서사가 이 변수의 변화를 서술했다"고 신고한 변수는
  // 이번 전송 한 번만 낱말 없이도 열린다. **낱말 필터만** 우회한다 — whenArmed·갈림길 동결은
  // 위에서 이미 걸러져 여기 오지도 않으므로, 신고로는 결정적 잠금을 못 푼다.
  const unlocked = state?.meta?.wordUnlock || {};
  return allow.filter((a) => !a.mentions || unlocked[a.id] || keysOf(a).some(reallyIn));
}

// 실제로 질문을 넣는 자리에서만 예산을 올린다. 사용자 발화나 지침 문구는 상한과 무관하다.
function auxRequest(schema, state, narrative, userText, historyText) {
  const seenText = [narrative, userText, historyText].filter(Boolean).join('\n');
  let cap = Math.max(400, auxOutputBudget(schema, state, seenText));
  const prompt = buildAuxPrompt(schema, state, narrative, userText, historyText, { addBudget(n) { cap += n; } });
  return { prompt, cap, seenText };
}

/**
 * @param historyText formatHistory()의 결과 (선택). 이번 턴 판단의 배경 맥락으로만 쓴다
 * @param opts.allowAll mentions 필터를 끈다. 루아 브리지는 서사 자리에 자리표시자를 박아
 *   **설치 시점에 한 번** 템플릿을 굽기 때문에, 여기서 거르면 mentions 변수가 영영 닫힌다.
 */
function buildAuxPrompt(schema, state, narrative, userText, historyText, opts = {}) {
  const varById = Object.fromEntries(schema.vars.map((v) => [v.id, v]));
  // 프롬프트와 적용이 같은 함수로 같은 글을 봐야 어긋나지 않는다.
  // 안 보여 준 변수를 나중에 받아 주면 거르는 의미가 없어진다.
  // allowAll(루아 브리지 템플릿 굽기)에서는 state도 안 넘긴다 — 설치 시점의 무장 상태로
  // 굳어버리면 whenArmed 변수가 템플릿에서 영영 빠진다. 브리지의 게이트는 적용 시점에 걸린다.
  const allow = auxAllowList(schema,
    opts.allowAll ? null : [narrative, userText, historyText].filter(Boolean).join('\n'),
    opts.allowAll ? null : state);
  // 시각 보고 (v1.19.0) — 시계를 보이는 봇 + skip_min이 열린 턴이면 분 대신 "장면이 끝난 시각"을 받는다.
  // 루아 브리지 굽기(allowAll)는 제외 — [지금]이 안 실려 시각을 비교할 기준이 없다(그쪽은 종전대로 분)
  // 🌙 깃발이 서 있는 동안도 제외 (v1.19.1) — 그 밤은 동기화 이벤트가 맡아 시각 보고가 비키므로, 시각을 물으면 시계가 멈춘다
  const clockAsk = !opts.allowAll && !!state && typeof state.vars?.[EPOCH_KEY] === 'number'
    && clockReportOpen(schema, allow.map((a) => a.id)) && !dayBreakPending(schema, state);
  const specs = allow.map((a) => {
    const v = varById[a.id];
    if (!v) return null;
    const cur = JSON.stringify(state.vars[a.id]);
    const desc = v.desc ? ` — ${v.desc}` : '';
    if (v.type === 'int' || v.type === 'float') {
      const today = state.bonds ? bondMod.room(schema, state, a.id) : Infinity;   // 관계 단계 (v1.67.0) — 오늘 남은 몫
      const gainCap = today === Infinity ? a.maxGain ?? a.maxDelta : Math.min(today, a.maxGain ?? a.maxDelta ?? today);
      const lossCap = a.maxLoss ?? a.maxDelta;
      const capDesc = (gainCap != null || lossCap != null)
        ? `증가 최대 +${gainCap ?? '무제한'}, 감소 최대 -${lossCap ?? '무제한'}`
        : '한도 무제한';
      if (clockAsk && a.id === SKIP_MIN) {
        return `- ${a.id} (${v.label ?? a.id}, 숫자): 현재 ${cur}. ※ 시간은 아래 규칙대로 "clock"(시각)으로 보고한다 — 이 칸은 시각을 정할 수 없을 때만 변화량(델타)으로. ${capDesc}${desc}`;
      }
      return `- ${a.id} (${v.label ?? a.id}, 숫자): 현재 ${cur}. 변화량(델타)으로 제시. ${capDesc}${desc}`;
    }
    if (v.type === 'enum')
      return `- ${a.id} (${v.label ?? a.id}, 선택): 현재 ${cur}. 다음 중 하나로만: ${v.enum.filter((x) => opts.allowAll || x === state?.vars?.[a.id] || valueOpen(schema, state, a, x)).join(' | ')}${desc}`;
    if (v.type === 'bool')
      return `- ${a.id} (${v.label ?? a.id}, 참/거짓): 현재 ${cur}. true 또는 false로 제시${desc}`;
    if (v.type === 'list')
      return `- ${a.id} (${v.label ?? a.id}, 목록): 현재 ${cur}. {"add": ["얻은 것"], "remove": ["잃은 것"]} 연산으로만 제시 (전체 교체 금지, 최대 ${v.maxItems ?? DEFAULT_LIST_MAX_ITEMS}개, 항목 ${v.itemMaxLength ?? DEFAULT_LIST_ITEM_MAXLEN}자 이내)${desc}`;
    return `- ${a.id} (${v.label ?? a.id}, 텍스트): 현재 ${cur}. 새 값 전체를 제시 (${a.maxLength ?? v.maxLength ?? DEFAULT_TEXT_MAXLEN}자 이내)${desc}`;
  }).filter(Boolean).join('\n');

  // 에셋 이미지 피기백 (by:'aux') — 상태 갱신 호출에 얹어 추가 비용 0으로 받는다.
  // 브리지 템플릿 굽기(allowAll)에는 안 얹는다 — 브리지는 changes/reasons만 회수한다 (retro 제약).
  const imgSpec = (!opts.allowAll && state)
    ? auxImageSpec(schema, makeLookup(schema, state.vars)).instruction : '';
  // 본문 AI가 그림 태그를 빠뜨린 응답 — 대사마다 누구 · 무슨 표정인지 묻는다 (v1.55.0). 멀쩡한 응답에는 한 글자도 안 는다
  const faceAsk = (!opts.allowAll && state) ? fillInstruction(schema, makeLookup(schema, state.vars), narrative) : '';

  // VN 무대 (v1.29.0, 옵트인) — 장소가 바뀐 문단의 인용을 같이 받는다. 배경이 장소를 쓰고, 장소를 읽을 변수가 있을 때만
  const vnCfg = (!opts.allowAll && state) ? vnMod.vnConfig(schema) : null;
  const movePlace = vnCfg && vnCfg.bg.pattern.includes('{place}')
    ? allow.find((a) => a.id === vnMod.placeVarOf(schema))?.id ?? null : null;   // 이번 턴에 보조가 바꿀 수 있는 장소만

  // 조정할 변수가 하나도 없는 호출 — 에셋 전용 봇(변수 0개)이거나 이번 턴에 mentions 게이트가
  // 전부 닫힌 경우다. 그때 "상태 변수의 변화만 출력하라 / [조정 가능 변수] (빈칸)"을 그대로 보내면
  // 시킨 일이 없는 지시서가 된다 — 모델이 image·suggest까지 같이 흘려버린다.
  // JSON 겉껍데기(changes/reasons)는 그대로 둔다: 파서·적용 경로가 한 갈래로 유지된다.
  if (faceAsk) opts.addBudget?.(600);
  const moved = movePlace ? state.meta?.vnFrom ?? null : null;   // 단추가 답보다 먼저 옮긴 턴 (v1.77.1)
  if (movePlace) opts.addBudget?.(moved ? 800 : 400);
  const noVars = !specs;
  const sheetAsk = (!opts.allowAll && state) ? sheetMod.auxAsk(schema, state) : null; // 동적 시트 (v1.27.0) — 이번 턴에 실린 시트만

  // 지금 몇 시인가 (v0.65) — 없으면 "밤까지 잤다" 같은 **절대 시점** 서술을 델타로 바꿀 수가 없다.
  // 상대량("3일 후")은 글에 답이 적혀 있어 시계 없이도 되지만, 한국어 RP의 시간 표현은
  // 대부분 절대 시점이다. 실측 사고: 큰 도약 한 번 뒤 매 턴 500분씩 밀림 — 보조는 자기가
  // 방금 민 시계를 확인할 방법이 없어 매번 처음처럼 "저녁까지의 간격"을 다시 넣고 있었다.
  // ⚠ 루아 브리지(allowAll)에는 안 싣는다. 브리지는 설치 시점에 템플릿을 한 번 굽고
  // 실행 때 `⟦cur:id⟧`를 채팅 변수로 치환하는데, 그 치환 목록이 schema.vars 뿐이라
  // 엔진 예약 키인 time_epoch은 채워지지 않는다. 게다가 채워 봐야 분 단위 정수라
  // 루아 쪽에 달력 산술이 또 필요하다 — 이미지가 없는 것과 같은 계열의 브리지 제약.
  const cfg = opts.allowAll ? null : timeConfig(schema);
  let nowLine = null;
  if (cfg && state && typeof state.vars?.[EPOCH_KEY] === 'number') {
    const cal = calendarOf(state.vars[EPOCH_KEY], cfg.calendar);
    nowLine = `[지금] ${formatDate(cfg.dateFmt, cal)} (${cfg.weekdays[cal.wd]}) ${formatClock(cfg.clockFmt, cal)}`;
  }
  // 이미 반영된 변화 — 끝난 일이라고 못 박아 이중 계산을 막는다.
  // 브리지 템플릿 굽기(allowAll)에는 안 싣는다: 설치 시점에 한 번 구워지므로 그때의 원장이
  // 영영 박혀 매 턴 거짓말이 된다.
  const memo = (!opts.allowAll && state?.meta?.lastChanges?.length) ? state.meta.lastChanges : null;
  // 시간 규칙은 보조가 실제로 시간을 만질 수 있을 때만 (skip 우편함이 열려 있어야 뜻이 있다)
  const timeRule = nowLine && allow.some((a) => a.id === SKIP_DAY || a.id === SKIP_MIN);
  // 하루 넘김 신고 (v1.7.0) — 하루를 닫는 액션이 있고, 보조에게 skip_day 창구가 **없을 때만**.
  // 숫자를 직접 줄 수 있는 봇(romance)은 그쪽이 더 표현력이 크고, 두 창구를 같이 열면
  // "자정 넘을 때만 skip_day" 규칙과 "하루 넘어가면 day_passed"가 서로 부딪친다.
  // 브리지 굽기(allowAll)에는 안 싣는다 — 브리지는 changes/reasons만 회수한다.
  // ⏩ 빨리 가기 턴(v1.28.0)엔 안 싣는다 — 반복이 이미 날을 닫았다
  const dayCloseSpec = (!opts.allowAll && !allow.some((a) => a.id === SKIP_DAY) && !(state?.meta?.ffRan?.days > 0))
    ? dayCloseAction(schema) : null;

  // 신고 전용 불일치 채널 (v0.71) — 허용 목록에 아예 없는 변수 = 서사가 손대면 안 되는
  // 시스템 항목(경성 축)이다. 서사가 그 변화를 선언하면 **보고만** 받는다: changes에 못
  // 실리니 변수는 안전하고, 통지로만 흘러 유저와 다음 턴 서사가 불일치를 알게 된다.
  // 브리지 템플릿 굽기(allowAll)에는 안 싣는다 — 브리지는 changes/reasons만 회수한다.
  const allowedIds = new Set((schema.updater?.allow || []).map((a) => a.id));
  const hush = state ? quietIds(schema, state.vars) : new Set(schema.vars.filter((v) => v.quiet === true).map((v) => v.id));
  const systemLabels = (!opts.allowAll && !noVars)
    ? schema.vars.filter((v) => !allowedIds.has(v.id) && !hush.has(v.id)).map((v) => v.label ?? v.id).slice(0, 24)
    : [];

  // 감지 신고 채널 (v0.74) — 낱말 게이트에만 닫힌 변수의 **label만** 싣는다 (현재값·상한은
  // 안 준다 — 조정 대상이 아니라 감지 대상이다). auxAllowList(null, state)는 낱말 필터 없이
  // whenArmed·갈림길 동결만 적용한 목록이라, 그 차집합이 "낱말 때문에 닫힌 것"과 정확히 같다.
  // whenArmed·동결로 닫힌 변수는 여기 안 실린다 — 결정적 잠금은 신고로도 못 연다.
  // 브리지 굽기(allowAll)에는 안 싣는다 — 설치 시점에 한 번 구워져 잠김 목록이 거짓말이 된다.
  const openIds = new Set(allow.map((a) => a.id));
  const detectable = (!opts.allowAll && state && schema.updater?.wordDetect !== false)
    ? auxAllowList(schema, null, state).filter((a) => a.mentions && !openIds.has(a.id)).slice(0, 24)
    : [];
  // 지난 턴 신고로 이번 턴만 열린 변수 — "앞선 대화 재계산 금지" 규칙의 명시적 예외를 달아야
  // 한다. 변화가 일어난 서사는 지난 턴 글이라, 예외 없이는 열어 줘도 모델이 스스로 버린다.
  const unlockedNow = allow.filter((a) => state?.meta?.wordUnlock?.[a.id]);

  return [
    noVars
      ? '너는 장면 분석기다. 아래 서사를 읽고 아래에서 요청한 항목만 JSON으로 출력하라.'
      : '너는 시뮬레이션 상태 관리자다. 아래 서사를 읽고 상태 변수의 변화만 JSON으로 출력하라.',
    '',
    nowLine, nowLine ? '' : null,
    noVars ? null : '[조정 가능 변수]', noVars ? null : specs, noVars ? null : '',
    memo ? '[직전 보조 호출 이후 이미 반영된 변화]' : null,
    memo ? memo.join('\n') : null, memo ? '' : null,
    historyText || null, historyText ? '' : null,
    userText ? '[유저의 행동/발화]' : null, userText || null, userText ? '' : null,
    '[이번 턴 서사]', narrative, '',
    '[규칙]',
    noVars
      ? '- 조정할 변수가 없다. changes와 reasons는 항상 빈 객체로 두어라.'
      : '- 유저의 행동과 서사에 명시적으로 드러난 변화만 반영하라. 언급 없는 변수는 포함하지 마라.',
    memo ? '- 위 "이미 반영된 변화"는 시스템이 이미 끝낸 일이다. 같은 것을 다시 세지 마라. 이번 턴 서사에서 **새로** 일어난 것만 보고하라.' : null,
    historyText ? '- 앞선 대화는 맥락 파악용이다. 거기서 이미 반영된 변화를 다시 세지 마라. 이번 턴 서사에서 새로 일어난 것만 반영하라.' : null,
    // 시간 — 절대 시점 서술("저녁이 되었다")을 [지금] 기준의 델타로 바꾸게 한다
    // ⏩ 빨리 가기 턴 — 시간 고정 줄 대신(그 깃발은 반복의 마지막 닫기 몫이라 "N분"이 틀리다) 날짜를 누가 넘겼는지 말한다
    state?.meta?.ffRan?.days > 0
      ? `- 이번 턴의 날짜는 시스템이 빨리 가기로 넘겼다(${state.meta.ffRan.from} → ${state.meta.ffRan.to}, ${state.meta.ffRan.days}일) — 날짜·시간은 적지 마라. 그 날들의 정산은 위 "이미 반영된 변화"에 다 있다.`
      : state?.meta?.timePin ? `- 이번 턴에 흐르는 시간은 시스템이 "${state.meta.timePin.label}" ${state.meta.timePin.min}분으로 굳혔다 — ${SKIP_MIN}${state.meta.timePin.day ? '과 ' + SKIP_DAY : ''}은 적지 마라.` : null,
    // 시각 보고 (v1.19.0) — 빼기를 시키지 않는다. 시각은 두 번 적어도 같은 시각이라 "밤이 되었다"를 다시 읽어도 시계가 더 안 밀린다
    clockAsk
      ? `- 시간은 분으로 계산하지 말고 시각으로 보고하라: 이번 서사가 끝난 시점의 시각을 최상위(changes 바깥) "clock"에 "HH:mm"(24시간)으로 적어라 — 흐른 분은 시스템이 [지금]과 비교해 계산한다. 시간이 흐르지 않았으면 clock을 넣지 마라. 회상·약속·대사 속 시각이 아니라, 장면이 끝난 지금의 시각이다.`
        + (allow.some((a) => a.id === SKIP_DAY)
          // 날짜는 달력 기준 (v1.19.1) — 옛 예시 "자고 일어남"은 새벽에 잠들어 같은 날 아침에 깬 장면에도 하루를 넘기게 했다
          ? ` 날짜가 바뀌었으면 ${SKIP_DAY}에 [지금]의 날짜에서 넘어간 날 수를 적고, clock에는 그날의 시각을 적어라 — 날짜는 달력 기준이다: 밤에 자고 이튿날 깼으면 1, 자정을 넘긴 새벽에 잠들어 같은 날 아침에 깼으면 0.`
          : (dayCloseSpec ? ' 날짜가 넘어갔으면 clock 대신 아래 day_passed 규칙을 따라라.' : ''))
        + ` ${SKIP_MIN}은 비워 두라 — 시각을 정할 수 없을 때만 흐른 분을 적어라.`
      : timeRule ? `- 시간은 [지금] 시각 이후로 **새로** 흐른 만큼만 보고하라. [지금]이 이미 밤이면 "밤이 되었다"는 서술에 시간을 더 밀지 마라. 자정을 넘길 때만 ${SKIP_DAY}를 올리고, ${SKIP_MIN}에는 그날 안에서 흐른 분만 담아라.` : null,
    // 하루 넘김 신고 (v1.7.0) — skip_day를 안 준 봇의 유일한 날짜 입구. 숫자 창구가 열려 있으면
    // 안 붙인다 (한 가지를 두 가지 방법으로 말하게 하면 둘 다 틀린다).
    dayCloseSpec
      ? `- 서사가 하루를 넘겼는데(잠들고 이튿날이 됨, "다음 날 아침", 며칠 뒤로 건너뜀 등) 유저가 [${dayCloseSpec.label ?? dayCloseSpec.id}] 버튼을 누르지 않았다면 "day_passed": true를 넣어라 — 시스템이 그 버튼과 똑같은 하루 정산을 대신 돌린다. **날짜가 실제로 넘어간 장면에서만** 넣어라: 같은 날 안에서 시간만 흐른 것(저녁이 됨, 몇 시간 뒤)이면 절대 넣지 마라. 넘어가지 않았으면 day_passed를 아예 넣지 마라.`
      : null,
    noVars ? null : '- 정기 수입·소비·시스템 이벤트로 인한 변화는 시스템이 별도 계산하니 반영하지 마라.',
    systemLabels.length
      ? `- 서사가 시스템 관리 항목(${systemLabels.join(', ')})의 변화를 명시적으로 선언했다면 그 값을 조정하려 하지 말고, "conflicts" 배열에 "무엇이 어떻게 선언됐는지"를 한 줄 문자열로 보고하라 (최대 3건). 선언이 없으면 conflicts를 아예 넣지 마라.`
      : null,
    detectable.length
      ? `- 다음 변수는 이번 턴 잠겨 있다: ${detectable.map((a) => `${varById[a.id]?.label ?? a.id}(${a.id})`).join(', ')}. 서사가 이들의 변화를 **명백히 서술**했을 때만 그 id를 "detected" 배열로 보고하라 (최대 4개, changes에는 넣지 마라 — 다음 턴에 열린다). 분위기·추측으로 넣지 말고, 서술이 없으면 detected를 아예 넣지 마라.`
      : null,
    unlockedNow.length
      ? `- ${unlockedNow.map((a) => `${varById[a.id]?.label ?? a.id}(${a.id})`).join(', ')} 변수는 지난 턴 감지 신고로 이번 턴만 열렸다. **지난 턴 서사**에서 일어난 그 변화를 이번 changes에 반영하라 (앞선 대화 재계산 금지 규칙의 예외다. 단, 위 "이미 반영된 변화"에 있는 것은 여전히 다시 세지 마라).`
      : null,
    noVars || !schema.updater?.guide ? null : `- ${schema.updater.guide}`,
    // 커뮤니티 보드 턴 갱신 (v0.95, 옵트인) — 같은 호출에 얹는다 (추가 호출 0).
    // 브리지 굽기(allowAll)에는 안 싣는다 — 브리지는 changes/reasons만 회수한다.
    (!opts.allowAll && state) ? (boardMod.auxSpec(schema, state, makeLookup, opts.addBudget) || null) : null,
    // 상점 첫 입고 (v0.96, 옵트인) — 재고가 빈 동안만 얹는다. 물갈이는 패널 버튼 전용.
    (!opts.allowAll && state) ? (shopMod.auxSpec(schema, state, makeLookup, opts.addBudget) || null) : null,
    // 메신저 선톡 (v1.2.0, 옵트인) — 확률+쿨다운에 든 턴만 얹는다 (평턴 비용 0)
    (!opts.allowAll && state) ? (msgrMod.auxSpec(schema, state, makeLookup, opts.addBudget) || null) : null,
    // 라이브 방송 (v1.42.0, 옵트인) — 방송 중인 턴만 채팅을 얹는다
    (!opts.allowAll && state) ? (streamMod.auxSpec(schema, state, opts.addBudget) || null) : null,
    // 주간 신문 (v1.74.0, 옵트인) — 새 호가 원고를 기다리는 답에만 얹는다
    (!opts.allowAll && state) ? (gazMod.auxSpec(schema, state, opts.addBudget) || null) : null,
    // 의뢰판 (v1.7.9, 옵트인) — 첫 게시·보충(minOffers 아래 + refillEvery)만 얹는다
    (!opts.allowAll && state) ? (questMod.auxSpec(schema, state, makeLookup, opts.addBudget) || null) : null,
    // 보조 갈림길 (v1.8.0, 옵트인) — 전송 단계 추첨·이벤트 트리거로 깃발이 선 턴만 얹는다 (평턴 비용 0)
    (!opts.allowAll && state) ? (choiceMod.auxSpec(schema, state, makeLookup) || null) : null,
    // 다음 행동 제안 (v0.43, 옵트인) — 같은 호출에 얹어 추가 비용 없이 받는다
    schema.suggest ? '' : null,
    schema.suggest ? `- 이어서 "suggest"에 유저가 다음에 입력할 만한 행동 제안 ${Math.min(Math.max(schema.suggest.count ?? 3, 2), 4)}개를 담아라. 각각 유저 시점의 짧은 한 문장(40자 이내), 서로 다른 방향으로.${schema.suggest.guide ? ` ${schema.suggest.guide}` : ''}` : null,
    // 동적 시트 (v1.27.0, 옵트인) — 이번 턴에 실린 시트가 있을 때만. 보조는 시트 본문을 안 본다: 사건을 이름에 붙여 적을 뿐(기록자지 심판이 아니다)
    sheetAsk ? '' : null,
    sheetAsk && sheetAsk.notes ? `- 이어서 "sheet_notes"에, 이 인물들(${sheetAsk.ids.join(', ')}) 중 이번 장면에서 캐릭터 시트에 남길 만한 변화(관계·몸·마음·가진 것·알게 된 것)가 분명히 있었던 사람만 이름별 한 줄(60자 이내)로 담아라. 없으면 "sheet_notes"를 빼라.` : null,
    sheetAsk && sheetAsk.moment ? '- 이번 장면에서 큰 사건이 일단락됐으면(싸움·여정·사건이 끝났거나 관계가 결정적으로 바뀜) 최상위에 "sheet_moment": true를 더하라. 아니면 빼라.' : null,
    '',
    '출력 형식 (JSON만, 다른 텍스트 금지):',
    noVars
      ? (schema.suggest
        ? '{"changes": {}, "reasons": {}, "suggest": ["행동 제안", "행동 제안"]}'
        : '{"changes": {}, "reasons": {}}')
      : (schema.suggest
        ? '{"changes": {"변수id": 값}, "reasons": {"변수id": "한 줄 사유"}, "suggest": ["행동 제안", "행동 제안"]}'
        : '{"changes": {"변수id": 값}, "reasons": {"변수id": "한 줄 사유"}}'),
    noVars ? null
      : (schema.suggest ? '변화가 없으면 changes와 reasons는 빈 객체로 두되 suggest는 항상 채워라' : '변화가 없으면 {"changes": {}, "reasons": {}}'),
    clockAsk ? '시간이 흘렀으면 최상위에 "clock"을 더하라 — 예: {"changes": {…}, "reasons": {…}, "clock": "18:30"}' : null,
    sheetAsk ? `시트 메모${sheetAsk.moment ? '·일단락' : ''}은 최상위에 — 예: {"changes": {…}, "reasons": {…}, "sheet_notes": {"${sheetAsk.ids[0]}": "왼팔을 다쳤다"}${sheetAsk.moment ? ', "sheet_moment": true' : ''}}` : null,
    faceAsk || null,
    imgSpec ? '' : null,
    imgSpec || null,
    movePlace ? '' : null,
    movePlace ? `If the scene moves to another place in this reply (you change "${movePlace}"), also include "move_at": a short quote (10-25 chars) copied EXACTLY from the paragraph where the new place begins.` : null,
    movePlace ? `- 이번 서사에서 실제로 여러 번 이동하면 출발지로 돌아온 경우에도 최상위 "scene_moves"에 도착 순서대로 모두 적어라(복귀 포함, 최대 8개). 예: [{"place":"도착지 이름","anchor":"도착 문단에서 그대로 딴 10~25자"},{"place":"돌아온 장소 이름","anchor":"복귀 문단의 고유한 인용"}]. place는 위 ${movePlace}의 허용 장소만. 언급·계획·회상은 제외한다. changes.${movePlace}에는 최종 장소가 달라질 때만 그 장소 하나를 적어라.` : null,
    moved ? movedAsk(schema, state, movePlace, moved) : null,
  ].filter((x) => x !== null).join('\n');
}

/** 단추가 답보다 먼저 장소나 날을 옮긴 턴 — 보조는 옮긴 뒤의 상태만 보니, 글이 어디서 시작하는지 따로 묻는다 (v1.77.1) */
function movedAsk(schema, state, movePlace, left) {
  const now = String(makeLookup(schema, state.vars)(movePlace) ?? ''), slept = left.slept != null, hm = (e) => `${String(Math.floor((e % MIN_PER_DAY) / 60)).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}`;
  const what = [left.place !== now ? `장소 ${left.place} → ${now}` : '', slept ? `시각 전날 ${hm(left.slept)} → 이튿날 ${hm(state.vars[EPOCH_KEY])}` : ''].filter(Boolean).join(' · ');
  return [
    `- [먼저 옮긴 턴] 서사를 쓰기 전에 시스템이 상태를 옮겨 놓았다(${what}). 서사는 대개 옮기기 전 장면에서 시작하므로 위에 적힌 현재 장소를 시작 장소로 여기지 마라.`,
    `  · 최상위 "scene_start"에 서사의 첫 문단이 실제로 벌어지는 장소 이름 하나를 적어라(${left.place} 또는 위 허용 장소).`,
    `  · "scene_moves"에는 그 뒤에 도착한 곳을 빠짐없이 적어라. 현재 장소인 ${now}에 도착한 것도 적는다.${slept ? ` 이번 턴은 최대 ${vnMod.VN_MAX_MOVES}개까지.` : ''}`,
    slept ? '  · scene_moves의 각 줄에 그 장면의 시각을 24시간 "time"으로 더하라. 글에 없으면 장면에 맞게 어림한다. 예: {"place":"장소 이름","anchor":"그대로 딴 인용","time":"22:30"}' : null,
  ].filter(Boolean).join('\n');
}

/**
 * 이번 턴 보조 호출의 출력 예산(토큰) — 열린 변수만큼 (v1.9.8).
 *
 * 상한이 400(클램프 후 1000토큰) 고정이던 때의 실사고: 롤 프로게이머 시뮬(변수 51 · 목록 18)의 경기 턴은
 * 10명짜리 목록 일곱(KDA·레벨·CS·아이템·스펠·궁·자원)이 remove+add 두 벌로 다시 써져 JSON만 3천 토큰.
 * 매 턴 잘렸고 잘린 응답은 버려져 "변수가 하나도 안 변하고 제안도 안 뜬다"가 됐다 — 변수를 줄이니 되살아났다는
 * 제보가 그 증거. 그래서 이번 턴 프롬프트에 실린 변수(낱말·액션 게이트 통과분)만 세어 예산을 잡는다:
 * · 목록: 지금 항목 수 × 항목 크기 × 2(갈아엎으면 remove+add) + 사유 한 줄. 빈 목록은 서너 개 얹을 몫
 * · 텍스트: 상한 글자 수 그대로 · 숫자/선택/참거짓: 값 + 사유 한 줄
 * · 봉투: 형식 + suggest 서너 줄 + conflicts/detected 여지
 * 어댑터는 이 값과 바닥 400 중 큰 쪽을 쓰고, 상점 첫 입고·게시판 같은 얹힘은 그 위에 더한다. 천장 10000 (v1.9.9).
 *
 * @param text 프롬프트를 만들 때 본 글(서사+유저 발화+맥락) — 낱말 게이트 판정이 buildAuxPrompt와 같아야 한다
 */
function auxOutputBudget(schema, state, text) {
  const tok = (s) => Math.ceil(String(s ?? '').length / 1.6);   // 한글 섞인 JSON — 대략 1.6자/토큰
  const varById = Object.fromEntries((schema?.vars || []).map((v) => [v.id, v]));
  let sum = 250;   // 봉투 — {"changes":…,"reasons":…,"suggest":[3줄]} + 신고 여지
  for (const a of auxAllowList(schema, text, state)) {
    const v = varById[a.id];
    if (!v) continue;
    if (v.type === 'list') {
      const cur = Array.isArray(state?.vars?.[a.id]) ? state.vars[a.id] : [];
      const n = Math.min(v.maxItems ?? DEFAULT_LIST_MAX_ITEMS, cur.length); // v1.14.3 — v.max·itemMaxLen·maxLen은 없는 키였다 (항상 기본값으로 잡혔다)
      const per = cur.length ? tok(cur.join('')) / cur.length + 4 : (v.itemMaxLength ?? DEFAULT_LIST_ITEM_MAXLEN) / 1.6 + 4;
      sum += n ? n * per * 2 + 30 : per * 3 + 30;
    } else if (v.type === 'text') {
      sum += tok('x'.repeat(Math.min(a.maxLength ?? v.maxLength ?? DEFAULT_TEXT_MAXLEN, 400))) + 30;
    } else {
      sum += 30;
    }
  }
  sum += sheetMod.auxBudget(schema, state);   // 동적 시트 메모·일단락 (v1.27.0)
  return Math.min(10000, Math.ceil(sum / 100) * 100);   // 천장 6000 → 10000 (v1.9.9, 유저 판단)
}

/**
 * 이번 턴 보조 호출에 시킬 일이 있나 — 호출을 건너뛸지 판단하는 유일한 기준.
 *
 * ⚠ 예전에는 `updater.allow.length > 0`으로만 판단했다. 그런데 상태 갱신 호출에는 이미지와
 * 행동 제안이 **얹혀 간다**(추가 호출 0이 설계의 핵심). 그래서 변수가 없는 봇 —
 * 에셋만 쓰려고 만든 봇 — 에서는 호출 자체가 건너뛰어져 이미지가 영영 안 붙었다.
 * 얹혀 가는 것이 하나라도 있으면 부른다.
 *
 * @param state 이미지 팩 게이트(when) 판정용. 없으면 팩 존재만으로 본다.
 */
function auxHasWork(schema, state = null, narrative = null) {
  if (state && narrative && fillInstruction(schema, makeLookup(schema, state.vars), narrative)) return true;   // 빠진 그림 (v1.55.0)
  if ((schema?.updater?.allow?.length ?? 0) > 0) return true;
  if (schema?.suggest) return true;
  if (boardMod.boardConfig(schema)) return true; // 보드 턴 갱신이 이 호출에 얹혀 간다 (v0.95)
  if (shopMod.shopConfig(schema)) return true;   // 상점 첫 입고가 얹혀 간다 (v0.96)
  if (msgrMod.msgrConfig(schema)) return true;   // 메신저 선톡이 얹혀 간다 (v1.2.0)
  if (streamMod.streamConfig(schema) && (!state || streamMod.isLive(schema, state))) return true;   // 라이브 채팅이 얹혀 간다 (v1.42.0)
  if (state ? gazMod.auxSpec(schema, state) : gazMod.gazetteConfig(schema)) return true;   // 신문 원고가 얹혀 간다 (v1.74.0)
  if (questMod.questConfig(schema)) return true;  // 의뢰판 게시가 얹혀 간다 (v1.7.9)
  // 동적 시트 일단락 신호 (v1.27.0) — 메모만으론 안 부른다(얹힘 전용). 시트가 실린 턴에만(물을 시트가 없으면 헛호출), 상태를 모르면 있다고 본다
  if (sheetMod.sheetsConfig(schema)?.moment && (!state || sheetMod.auxAsk(schema, state))) return true;
  // 보조 갈림길 (v1.8.0) — 깃발이 선 턴만. 상태를 모르면 있다고 본다
  if (choiceMod.liveConfig(schema) && (!state || (state.meta?.liveAsk && !state.meta.pendingChoice))) return true;
  // 이미지 — 'main'은 본 프롬프트에 직접 주입되므로 보조 호출과 무관하다.
  // 게이트가 전부 닫힌 턴에는 지시문이 비므로 그때는 부를 이유가 없다.
  if ((schema?.assets?.packs?.length ?? 0) > 0) {
    const by = schema.assets.by ?? 'aux';
    if (by === 'aux' || by === 'aux_flow') {
      if (!state) return true; // 상태를 모르면 있다고 본다 — 건너뛰어 잃는 쪽이 더 나쁘다
      if (auxImageSpec(schema, makeLookup(schema, state.vars)).instruction) return true;
    }
  }
  return false;
}

// ── 채팅 명령 ────────────────────────────────────────────────
// 배포받은 유저는 플러그인 패널을 안 연다. 그런데 "이번에 맺은 계약"처럼 제작자가 미리
// 알 수 없는 것은 누군가 손으로 넣어야 한다. 액션 버튼으로는 안 된다 — 버튼은 미리 정해둔
// 것만 누를 수 있고, 계약 이름과 금액은 유저가 그 자리에서 적어야 하는 값이다.
// 그래서 채팅 입력창에 치는 명령으로 받는다. 변수에 `cmd`를 달아 두면 열린다.
//
//   /계약 헤세 상단 양모 +12 @+1080   목록에 추가 (int면 델타, text/enum이면 대입)
//   /계약- 헤세 상단 양모             목록에서 제거
//
// 명령 줄은 모델에게 가기 전에 확인 문구로 바뀐다. 지우지 않는 이유는 두 가지다:
// ① 유저 메시지가 통째로 비면 빈 턴이 된다 ② 모델이 등록 사실을 알아야 그에 맞게 서술한다.
const CMD_LINE_RE = /^[ \t]*\/([^\s\/-][^\s-]*)(-?)[ \t]*(.*)$/;

/**
 * 이 스키마가 열어 둔 채팅 명령 목록.
 *
 * ⚠ 명령 이름은 플러그인이 아니라 **제작자**가 변수마다 붙인다. 그래서 유저는 자기가 쓰는 봇에
 *   무슨 명령이 있는지 알 방법이 없었다 — 상태창 {commands}와 편집기 명령 탭이 여기서 같이 읽어
 *   서로 어긋나지 않게 한다. 문법은 손으로 적는 게 아니라 **변수 타입이 정한다.**
 */
function commandSpecs(schema) {
  return (schema.vars || []).filter((v) => v.cmd).map((v) => {
    const c = `/${v.cmd}`;
    const en = v.enum || [];
    const usage = v.type === 'list'
      ? [[`${c} 내용`, '목록에 넣는다'], [`${c}- 내용 일부`, '목록에서 뺀다 — 일부만 써도 찾는다']]
      : (v.type === 'int' || v.type === 'float')
        ? [[`${c} +5`, '지금 값에서 더하거나 뺀다 (-5도 같다)'], [`${c} 30`, '부호가 없으면 그 값으로 지정한다']]
        : v.type === 'enum'
          ? [[`${c} ${en.slice(0, 3).join(' / ')}${en.length > 3 ? ' / …' : ''}`, '선택지 중 하나로 바꾼다']]
          : v.type === 'bool'
            ? [[`${c} on`, '켠다 (끄려면 off)']]
            : [[`${c} 내용`, `적은 그대로 넣는다 (비우려면 ${c}-)`]];
    return { cmd: v.cmd, id: v.id, label: v.label ?? v.id, type: v.type, usage };
  });
}

/**
 * 제거 명령의 인자를 실제 항목에 맞춘다.
 *
 * ⚠ 목록 제거는 완전일치라서, 유저가 친 `/계약- 헤세 상단 양모`로는
 *   `"헤세 상단 양모 +12 @1093"`이 안 지워졌다. 금액이야 안다 쳐도 `@1093`은
 *   시스템이 굳힌 값이라 유저가 알 방법이 없다 — 제거가 사실상 막혀 있었다.
 *   (AI는 목록 현재값을 보고 쓰니 완전일치로 충분하다. 사람만 못 맞춘다.)
 *
 * 완전일치 → 앞머리 → 부분일치 순으로 좁힌다. 하나로 안 좁혀지면 후보를 돌려주고
 * 부르는 쪽이 되묻는다 — 여럿 중 아무거나 지우는 건 조용히 틀리는 것보다도 나쁘다.
 * @returns {string|string[]|null} 항목 하나 / 후보 여럿 / 없음
 */
function matchListItem(list, arg) {
  const arr = Array.isArray(list) ? list : [];
  const a = String(arg).trim();
  if (arr.includes(a)) return a;
  const norm = (s) => String(s).replace(/\s+/g, '').toLowerCase();
  const na = norm(a);
  if (!na) return null;
  for (const pick of [arr.filter((it) => norm(it).startsWith(na)),
    arr.filter((it) => norm(it).includes(na))]) {
    if (pick.length === 1) return pick[0];
    if (pick.length > 1) return pick;
  }
  return null;
}

/** 이 목록이 어딘가에서 sum()으로 합산되는가 — 그렇다면 항목 끝의 숫자가 의미를 갖는다 */
function isSummedList(schema, id) {
  const re = new RegExp(`sum\\s*\\(\\s*${id}\\b`);
  const exprs = [
    ...(schema.derived || []).map((d) => d.expr),
    ...(schema.rules?.onTurn || []).map((r) => r.expr || r.expire),
    ...(schema.rules?.events || []).flatMap((e) => [e.when, ...(e.effects || []).map((f) => f.expr)]),
    ...(schema.directives || []).map((d) => d.when),
    ...(schema.actions || []).flatMap((a) => [a.when, ...(a.effects || []).map((f) => f.expr), ...(Array.isArray(a.detours) ? a.detours : []).flatMap((d) => [d?.when, ...(d?.effects || []).map((f) => f.expr)])]),
  ];
  return exprs.some((e) => typeof e === 'string' && re.test(e));
}

/**
 * 유저 입력에서 채팅 명령을 뽑아 적용한다. 순수 함수 — state를 직접 고치지 않고 새 vars를 돌려준다.
 * 모르는 명령은 손대지 않는다 (유저가 그냥 '/'로 시작하는 말을 썼을 수 있다).
 * @returns {{ text: string, applied: Array, vars: object }}
 */
function applyChatCommands(schema, state, text, rng) {
  const byCmd = {};
  for (const v of schema.vars) if (v.cmd) byCmd[v.cmd] = v;
  // /선택은 변수 명령이 아니라 갈림길(choices) 내장 명령 — 갈림길이 있는 스키마면 항상 열린다
  const hasChoices = [...(schema.rules?.events || []), ...(schema.rules?.randomEvents?.table || [])]
    .some((e) => Array.isArray(e.choices) && e.choices.length) || !!choiceMod.liveConfig(schema);
  // /액션도 내장 — 우상단 플로팅 버튼이 v0.55에서 사라져서, 클릭 조작(mainDom)이 거부된
  // 환경에서는 이 명령이 액션을 켜는 유일한 통로다. 상태창 범례가 이름을 보여준다.
  const hasActions = (schema.actions || []).length > 0;
  // /날짜도 내장 — 시간 체계를 켠 봇이면 항상 열린다 (아래 분기 주석 참고)
  const cmdTcfg = timeConfig(schema);
  // /시트도 내장 (v1.27.0) — 시트 기능을 켜고 command를 안 끈 봇. 같은 이름의 변수 명령이 있으면 그쪽이 이긴다
  const sheetCfg = sheetMod.sheetsConfig(schema);
  const hasSheets = !!(sheetCfg && sheetCfg.command);
  if ((!Object.keys(byCmd).length && !hasChoices && !hasActions && !cmdTcfg && !hasSheets) || !text || !text.includes('/')) {
    return { text, applied: [], vars: state.vars, pick: null, meta: null, sheetAsk: null };
  }
  const vars = { ...state.vars };
  const applied = [];
  let pick = null;
  let meta = null; // /액션이 무장을 바꿨을 때만 채워진다 — 호스트가 state.meta에 반영
  let msgr = null; // 즉시 액션이 톡방 알림을 냈을 때 (v1.59.0) — 호스트가 state.msgr에 반영
  let sheetAsk = null; // /시트 (v1.27.0) — { ids: string[] | null }. 호스트가 meta.sheetQueue에 얹는다
  const out = text.split('\n').map((line) => {
    const m = line.match(CMD_LINE_RE);
    if (!m) return line;
    const [, cmd, minus, argRaw] = m;
    // 액션 토글 — toggleAction과 같은 검증(쿨다운·when)을 그대로 탄다
    if (cmd === '액션' && !byCmd['액션'] && hasActions) {
      const arg = argRaw.trim();
      const acts = schema.actions;
      const labels = acts.map((a) => String(a.label ?? a.id));
      const usage = () => {
        const armedSet = (meta ?? state.meta)?.armed || {};
        return `(시스템: 액션 — 이렇게 켜고 끕니다: ${acts.map((a) =>
          `/액션 ${a.label ?? a.id}${armedSet[a.id] ? ' [켜짐]' : ''}`).join(' · ')})`;
      };
      if (!arg) return usage();
      let idx = -1;
      if (/^\d+$/.test(arg)) idx = Number(arg) - 1;
      else {
        const hit = matchListItem(labels, arg) ?? matchListItem(acts.map((a) => a.id), arg);
        if (Array.isArray(hit)) return `(시스템: 액션 — '${arg}'에 여럿이 걸립니다: ${hit.join(' / ')}. 더 길게 적어 주세요)`;
        if (hit !== null) idx = labels.indexOf(hit) >= 0 ? labels.indexOf(hit) : acts.findIndex((a) => a.id === hit);
      }
      if (idx < 0 || idx >= acts.length) return usage();
      const a = acts[idx];
      // 누르는 즉시 처리하는 액션 (v1.59.0) — 전엔 "runInstant로"라는 안쪽 말이 유저 글에 박혀 모델에게 갔고 아무 일도 안 했다
      if (a.instant === true) {
        const r = runInstant(schema, { ...state, vars: { ...vars }, meta: meta ?? state.meta, ...(msgr ? { msgr } : {}) }, a.id);
        if (!r.done) return `(시스템: 액션 ${a.label ?? a.id} — ${r.blocked})`;
        Object.assign(vars, r.state.vars); meta = r.state.meta; msgr = r.state.msgr ?? null;
        applied.push({ id: `action:${a.id}`, from: null, to: true, how: '처리' });
        return `(시스템: 액션 ${a.label ?? a.id} — 처리함)`;
      }
      // 명령 앞줄이 변수를 바꿨을 수 있으니 지금까지의 vars로 판정한다 (클릭 조작과 같은 검증기)
      const r = toggleAction(schema, { ...state, vars: { ...vars }, meta: meta ?? state.meta }, a.id);
      if (r.blocked) return `(시스템: 액션 ${a.label ?? a.id} — ${r.blocked})`;
      meta = r.state.meta;
      applied.push({ id: `action:${a.id}`, from: !r.armed, to: r.armed, how: r.armed ? '무장' : '해제' });
      return `(시스템: 액션 ${a.label ?? a.id} — ${r.armed ? '켜짐 ●' : '꺼짐'})`;
    }
    // 시트 갱신 (v1.27.0) — 깃발만 세운다. 갱신은 이번 응답 뒤 어댑터가 (설계 §10). 이름 없으면 이번 프롬프트에 실린 시트 전부(null)
    if (cmd === '시트' && !byCmd['시트'] && hasSheets) {
      const arg = argRaw.trim();
      if (minus || (arg && !sheetMod.SHEET_ID_RE.test(arg))) return `(시스템: 시트 — 이렇게 씁니다: /시트 (지금 나온 시트 전부) · /시트 리비아 (그 시트만, 이름은 1~${sheetMod.LIMITS.idMax}자·⟧·:·줄바꿈 없이))`;
      const ids = arg ? [arg] : null;
      sheetAsk = !sheetAsk ? { ids } : { ids: sheetAsk.ids && ids ? [...new Set([...sheetAsk.ids, ...ids])] : null };
      applied.push({ id: 'sheet', from: null, to: arg || '전부', how: '시트' });
      return '(시스템: 시트 갱신 — 이번 응답 뒤)';
    }
    // 갈림길 선택 — 기록만 한다. 집행(효과·주입)은 다음 전송 단계의 것 (rand·변화 로그·리롤 안정)
    if (cmd === '선택' && !byCmd['선택'] && hasChoices) {
      const arg = argRaw.trim();
      const ev = pendingChoiceEvent(schema, state);
      if (!ev) return '(시스템: 지금 고를 선택지가 없음)';
      const labels = ev.choices.map((c) => String(c.label ?? ''));
      let idx = -1;
      if (/^\d+$/.test(arg)) idx = Number(arg) - 1;
      else if (arg) {
        const hit = matchListItem(labels, arg);
        if (Array.isArray(hit)) return `(시스템: 선택 — '${arg}'에 여럿이 걸립니다: ${hit.join(' / ')}. 번호로 고르세요)`;
        if (hit !== null) idx = labels.indexOf(hit);
      }
      if (idx < 0 || idx >= labels.length) {
        return `(시스템: 선택 — 이렇게 고르세요: ${labels.map((l, i) => `/선택 ${i + 1} (${l})`).join(' · ')})`;
      }
      // 명령 앞줄이 변수를 바꿨을 수 있으니 지금까지의 vars로 검증한다 (클릭 조작과 같은 검증기)
      const v = pickChoice(schema, { meta: state.meta, vars }, idx);
      if (!v.ok) return `(시스템: 선택 — ${v.reason})`;
      pick = idx;
      applied.push({ id: `choice:${ev.id}`, from: null, to: v.label, how: '선택' });
      return `(시스템: 선택 — ${idx + 1}. ${v.label})`;
    }
    // 날짜 세팅 (v0.61.1) — 시계(time_epoch)는 세이브에 산다. 시간 탭의 시작값을 고쳐도
    // 진행 중인 채팅에는 소급되지 않고(실측 문의: "작중은 10월인데 상태창이 3월"),
    // 보조 AI의 skip 보고는 캡이 있어 몇 달을 못 건넌다. 진행 중 시계를 맞추는 직통로.
    if (cmd === '날짜' && !byCmd['날짜'] && cmdTcfg) {
      const arg = argRaw.trim();
      const from = Number(vars[EPOCH_KEY] ?? cmdTcfg.startEpoch);
      const curCal = calendarOf(from, cmdTcfg.calendar);
      const show = (cal2) => `${formatDate(cmdTcfg.dateFmt, cal2)} (${cmdTcfg.weekdays[cal2.wd]}) ${formatClock(cmdTcfg.clockFmt, cal2)}`;
      if (!arg) {
        return `(시스템: 날짜 — 지금 ${show(curCal)}. 이렇게 맞춥니다: /날짜 2026-10-05 또는 /날짜 2026-10-05 14:00)`;
      }
      const parts = parseStart(arg, cmdTcfg.calendar);
      if (!parts) {
        return `(시스템: 날짜 — '${arg}'를 읽을 수 없음. "YYYY-MM-DD" 또는 "YYYY-MM-DD HH:mm" 형식의 실재하는 날짜여야 합니다)`;
      }
      // 시각을 안 적었으면 지금 시각을 유지한다 — 보통은 날짜만 옮기고 싶은 것이다
      if (!arg.includes(':')) { parts.h = curCal.h; parts.mi = curCal.mi; }
      const toEpoch = epochFrom(parts, cmdTcfg.calendar);
      if (toEpoch === from) return '(시스템: 날짜 — 바뀐 것 없음)';
      vars[EPOCH_KEY] = toEpoch;
      applied.push({ id: EPOCH_KEY, from, to: toEpoch, how: '날짜 지정' });
      return `(시스템: 날짜 — ${show(calendarOf(toEpoch, cmdTcfg.calendar))}로 맞춤)`;
    }
    const def = byCmd[cmd];
    if (!def) return line;                     // 모르는 명령 — 유저 글이다, 건드리지 않는다
    const arg = argRaw.trim();
    const from = vars[def.id];
    let to, how, removed = null;
    // 이름만 쳤거나 못 알아들을 말이면 쓰는 법을 알려 주고 아무것도 안 바꾼다 (v1.59.0) — 전엔 /금만 치면 0이 되고 /클래스만 치면 빈 글이 됐다
    const usage = () => `(시스템: ${def.label ?? def.id} — 이렇게 씁니다: ${commandSpecs({ vars: [def] })[0].usage.map(([u, w]) => `${u} (${w})`).join(' · ')})`;
    if (!arg && !(minus && def.type === 'text')) return usage();
    if (def.type === 'list') {
      if (minus) {
        // 유저는 항목을 글자까지 외우고 있지 않다. 앞머리만 맞아도 찾아 준다.
        const hit = matchListItem(from, arg);
        if (hit === null) {
          return `(시스템: ${def.label ?? def.id} — '${arg}'와 맞는 항목이 없음)`;
        }
        if (Array.isArray(hit)) {
          const clk = listClockNow(schema, { vars }, def.id);
          return `(시스템: ${def.label ?? def.id} — '${arg}'에 여럿이 걸립니다: ${hit.map((h) => dueText(h, clk)).join(' / ')}`
            + '. 지울 것 하나만 가려지게 더 적어 주세요)';
        }
        removed = hit;
        to = applyListOps(def, from, { remove: [hit] }); how = '제거';
      } else {
        const add = resolveRelativeExpiry(schema, { vars }, def.id, [arg], rng);
        to = applyListOps(def, from, { add }); how = '등록';
      }
    } else if (def.type === 'int' || def.type === 'float') {
      // 붙여 쓴 /금-300의 -는 명령 이름 뒤 빼기 표시로 잘려 나온다 — 숫자에서는 부호다 (v1.59.0, 300으로 지정되던 것)
      const signed = (minus && !/^[+-]/.test(arg) ? '-' : '') + arg, n = readNum(signed);
      if (n === undefined) return line;
      // 부호를 붙였으면 증감, 안 붙였으면 그 값으로 지정
      const step = /^[+-]/.test(signed);
      to = coerce(def, step ? Number(from) + n : n);
      how = step ? '조정' : '지정';
    } else {
      const flag = def.type === 'bool' ? readBool(arg) : null;
      if (flag === undefined) return usage();
      to = coerce(def, def.type === 'bool' ? flag : arg);
      how = '지정';
    }
    // 거부와 '변화 없음'은 다르다. 거부는 왜 거부됐는지 말해 줘야 유저가 고칠 수 있다.
    if (to === undefined) {
      const why = def.type === 'enum' ? `${def.enum.join(' | ')} 중 하나여야 함` : '값을 받아들일 수 없음';
      return `(시스템: ${def.label ?? def.id} — '${arg}' 거부됨, ${why})`;
    }
    if (JSON.stringify(to) === JSON.stringify(from)) {
      return `(시스템: ${def.label ?? def.id} — 바뀐 것 없음)`;
    }
    // sum()으로 합산되는 목록에 숫자 없는 항목이 들어가면 조용히 0이 된다.
    // "나무 +12G"처럼 단위를 붙이는 건 사람이 제일 자연스럽게 저지르는 실수다.
    // 등록되는 그 순간 눈앞에서 알려 줘야 고칠 수 있다.
    if (def.type === 'list' && !minus && isSummedList(schema, def.id) && itemValue(arg) === null) {
      vars[def.id] = to;
      applied.push({ id: def.id, from, to, how: '등록' });
      return `(시스템: ${def.label ?? def.id} 등록 — ${arg}`
        + ` ⚠ 끝이 숫자가 아니라 합산에서 0으로 잡힙니다. 단위를 빼고 "… +12"처럼 숫자로 끝내세요)`;
    }
    vars[def.id] = to;
    applied.push({ id: def.id, from, to, how });
    // 목록은 방금 건드린 항목만 보여준다. 제거는 유저가 친 말이 아니라
    // **실제로 지워진 항목**을 되돌려 준다 — 앞머리만 쳤을 때 뭐가 지워졌는지 확인할 자리다.
    // 되돌려 주는 글자도 기한을 환산한다 (v1.7.1) — /퀘스트 소탕 @+5 를 치면 시스템은 @452로
    // 굳혀 저장하는데, 그 숫자를 그대로 되비추면 유저는 자기가 친 5일이 어디 갔는지 모른다
    const shown = Array.isArray(to)
      ? dueText(minus ? (removed ?? arg) : (to[to.length - 1] ?? arg), listClockNow(schema, { vars }, def.id))
      : String(to);
    return `(시스템: ${def.label ?? def.id} ${how} — ${shown})`;
  }).join('\n');
  return { text: out, applied, vars, pick, meta, sheetAsk, msgr };
}

// ── 보조가 답하지 못한 응답 (v1.58.0) ────────────────────────
// 실사고 2026-12-25: 채팅에 묶인 프리셋의 보조 모델이 제공처에서 없어져 매 턴 거절당했다. 본문은 멀쩡히 오니 유저는 모르고,
// 이야기는 이튿날 점심인데 상태창은 전날 밤에 멈춰 있었다. 까닭을 갈라 사람 말로 알린다(어댑터 — 입력창 위 한 줄과 [🔄 다시 반영]).

/** 추론 모델의 생각 — 리수가 응답 맨 앞에 <Thoughts>…</Thoughts>로 붙여 저장한다. 닫히지 않은 것은 본문을 먹을 수 있어 생각으로 안 본다 */
const THINK_HEAD_RE = /^(?:\s*<(thoughts?|think(?:ing)?|reasoning)>[\s\S]*?<\/\1>\s*)+/i;
/** 맨 앞의 생각을 떼고 벌어진 일만 — 생각까지 보내면 글이 두 배가 되고(유저의 베리디아 응답은 절반이 생각이었다), 거기 적힌 궁리를 일어난 일로 셀 수 있다 */
function dropThoughts(text) {
  const src = String(text ?? '');
  return src.slice(THINK_HEAD_RE.exec(src)?.[0].length ?? 0);
}

const AUX_FAILS = [   // 위에서부터 처음 맞는 것. 글은 제공자마다 달라 낱말로만 본다
  ['plugin', /unknown plugin/i],
  ['gone', /deprecat|decommission|no longer (?:available|supported)|has been (?:retired|removed|shut ?down)|model[_ ]not[_ ]found|(?:unsupported|invalid|unknown) model|\bmodels?\b[^\n]{0,90}?\b(?:does not exist|not found|not supported)/i],
  ['quota', /\b(?:429|402)\b|rate.?limit|quota|resource.?exhausted|insufficient|credits?\b|billing|too many requests/i],
  ['key', /\b(?:401|403)\b|unauthori[sz]ed|forbidden|authenticat|permission.?denied|api.?key|token (?:is )?(?:expired|invalid)/i],
  ['refuse', /prohibited|safety|content.?(?:filter|policy)|blocked|recitation|flagged|moderation/i],
  ['down', /\b5\d\d\b|overload|unavailable|time[d]?.?out|network|fetch|econn|socket|abort|terminated|temporar|try again|internal (?:server )?error|bad gateway/i],
];
const REFUSED_RE = /\b(?:can(?:'|’)?t|cannot|can not|unable to|won(?:'|’)?t)\b[^.\n]{0,24}\b(?:help|assist|continue|comply|provide|process|engage|do)\b|죄송|거절|도와드릴 수 없|응할 수 없|처리할 수 없/i;

/**
 * 보조 호출이 왜 안 됐나. raw = 리수 · 제공자가 준 오류 글, answered = 답은 왔는데 JSON으로 못 읽은 글일 때.
 * 반환 { kind, name?, raw? } — 스냅샷에 남으므로(세이브 파일에 실린다) 오류 원문은 모르는 까닭일 때만, 긴 글자(열쇠)를 가리고 앞머리만
 */
function auxFailure(raw, answered = false) {
  const text = String(raw ?? '').trim();
  if (!text) return { kind: 'empty' };
  if (answered) return { kind: REFUSED_RE.test(text) ? 'refuse' : 'garbled' };
  const kind = AUX_FAILS.find(([, re]) => re.test(text))?.[0];
  if (!kind) return { kind: 'other', raw: text.replace(/\s+/g, ' ').replace(/[A-Za-z0-9_+/=.-]{20,}/g, '…').slice(0, 100) };
  const name = kind === 'gone' ? (/\bmodel\s*\\*["'`“]([^"'`”\\\n]{2,60})\\*["'`”]/i.exec(text) || /\bmodels\/([\w.-]{3,60})/i.exec(text))?.[1] : null;
  return name ? { kind, name } : { kind };
}

/** 알림에 쓸 글 → { title, why }. vars = 상태창에 보일 변수가 있는 봇인가 */
function auxMissText(miss, { vars = true } = {}) {
  const SET = '리수 설정에서 [보조 모델]을';
  const why = {
    gone: `보조 모델${miss?.name ? `(${miss.name})` : ''}이 이제 없는 모델이래요. ${SET} 다른 것으로 바꾼 뒤에 눌러 주세요.`,
    key: '보조 모델에 로그인이 안 돼요. API 키나 로그인을 확인한 뒤에 눌러 주세요.',
    quota: `보조 모델이 사용 한도에 걸렸어요. 조금 뒤에 누르거나 ${SET} 바꿔 주세요.`,
    refuse: `보조 모델이 이 장면을 거절했어요. 다시 눌러도 그러면 ${SET} 바꿔 주세요.`,
    plugin: `보조 모델을 주는 플러그인이 잠깐 빠졌어요. 리수를 새로고침한 뒤에 눌러 주세요. 그래도 그러면 ${SET} 다시 골라 주세요.`,   // 플러그인을 넣거나 켜고 끈 직후 — 새로 열면 돌아온다 (risu-facts)
    down: '보조 모델과 연결이 끊겼어요. 조금 뒤에 눌러 주세요.',
    garbled: `보조 모델의 답을 읽을 수 없었어요. 다시 눌러도 그러면 ${SET} 바꿔 주세요.`,
    empty: '보조 모델이 빈 답을 보냈어요. 다시 눌러 주세요.',
    bridge: '루아 브리지가 답하지 않았어요. 리롤하면 다시 받아요. 자꾸 그러면 ⚙ SimCore 패널의 [현황] → [연결 상세]를 봐 주세요.',
    blocked: '이 리수에서는 플러그인이 모델을 바로 못 불러요. ⚙ SimCore 패널의 [편집 작업공간]에서 [루아 브리지 설치/갱신]을 눌러 주세요.',
    switch: '이 리수에서는 루아 브리지로 받아야 해서 다음 응답부터 반영돼요. 이번 것은 리롤하면 받아요.',
    cut: '반영하는 중에 창이 닫히거나 새로고침됐어요. 다시 눌러 주세요.',   // v1.59.0 — 못 받은 까닭이 아니라 처리하다 끊긴 것 · 다른 글로 넘긴 것
    swipe: '다른 글로 넘겼어요. 누르면 지금 보이는 글로 다시 맞춰요 — 그 뒤에 산 것이나 고친 값은 되돌아가요.',
  }[miss?.kind] ?? `보조 모델을 부르지 못했어요${miss?.raw ? `(${miss.raw})` : ''}. 다시 눌러 주세요.`;
  return { title: vars ? '이 응답은 아직 상태창에 반영되지 않았어요.' : '보조 모델이 답하지 못해 이 응답의 그림이나 제안이 빠졌을 수 있어요.', why };
}

/** 보조 모델 응답 파싱 (관대하게: <Thoughts> 서두/코드펜스/앞뒤 잡담 허용) */
function parseAuxResponse(text) {
  const obj = extractJsonObject(text, 'changes');
  if (!obj) return null;
  // (함수 안에 두는 이유: test-parse가 이 함수를 단독 추출해 평가한다)
  const KNOWN_AUX_KEYS = ['changes', 'reasons', 'suggest', 'conflicts', 'detected', 'image', 'images', 'board', 'hot', 'shop', 'quests', 'choices', 'msgr', 'stream', 'gazette', 'day_passed', 'clock', 'sheet_notes', 'sheet_moment', 'move_at', 'scene_moves', 'scene_start', 'faces'];
  // (v1.14.5) 아는 최상위 키가 하나도 없는 객체({"delta":…})는 형식 위반 — "변화 없음"으로 삼키면 어댑터의 재시도 기회를 잃는다
  if (!KNOWN_AUX_KEYS.some((k) => k in obj)) return null;
  const changes = (obj.changes && typeof obj.changes === 'object' && !Array.isArray(obj.changes)) ? { ...obj.changes } : {};
  // day_passed·conflicts를 changes 안에 넣는 모델이 있다 — 변수로 오해해 버리지 말고 끌어올린다 (v1.14.5)
  const dayNested = changes.day_passed; delete changes.day_passed;
  // 동적 시트 (v1.27.0) — changes 안에 넣어 온 모델도 받는다 (day_passed와 같은 관대함)
  const sheetNotesRaw = obj.sheet_notes ?? changes.sheet_notes; delete changes.sheet_notes;
  const sheetMomentRaw = obj.sheet_moment ?? changes.sheet_moment; delete changes.sheet_moment;
  const confNested = Array.isArray(changes.conflicts) ? changes.conflicts : null; delete changes.conflicts;
  const dayRaw = obj.day_passed ?? dayNested;
  const conflicts = Array.isArray(obj.conflicts) ? obj.conflicts : confNested;
  const msgr = Array.isArray(obj.msgr) ? obj.msgr : (Array.isArray(obj.msgr?.msgr) ? obj.msgr.msgr : null); // {"msgr":{"msgr":[…]}} 겹포장도 받는다
  return { changes, reasons: obj.reasons || {}, suggest: obj.suggest ?? null,
    conflicts,
    detected: Array.isArray(obj.detected) ? obj.detected : null, // 감지 신고 (v0.74) — 다음 턴 1회 해제
    image: obj.image ?? null, images: Array.isArray(obj.images) ? obj.images : null,
    faces: Array.isArray(obj.faces) ? obj.faces : null,   // 빠진 그림 (v1.55.0) — 정제는 assets.placeFaces가
    // 커뮤니티 보드 델타 (v0.95) — 정제는 board 모듈이. 현재 화제 기사(v1.1.0)는 board 안의
    // "hot"이 규격이지만, 모델이 최상위에 내는 경우가 잦아 여기서 board로 접어 넣는다 (관대 수용)
    board: (obj.hot && typeof obj.hot === 'object')
      ? { ...(obj.board || {}), hot: obj.board?.hot ?? obj.hot }
      : (obj.board ?? null),
    shop: obj.shop ?? null,    // 상점 입고 (v0.96) — 정제는 shop 모듈이
    quests: (obj.quests && typeof obj.quests === 'object') ? obj.quests : null,  // 의뢰판 게시 (v1.7.9) — 정제는 quest 모듈이
    choices: (obj.choices && typeof obj.choices === 'object') ? obj.choices : null, // 보조 갈림길 (v1.8.0) — 정제는 choice 모듈이
    msgr,  // 메신저 선톡 (v1.2.0) — 정제는 messenger 모듈이
    stream: (obj.stream && typeof obj.stream === 'object') ? obj.stream : null,  // 라이브 채팅 (v1.42.0) — 정제는 stream 모듈이
    gazette: (obj.gazette && typeof obj.gazette === 'object') ? obj.gazette : null,  // 주간 신문 원고 (v1.74.0) — 정제는 gazette 모듈이
    // 하루 넘김 신고 (v1.7.0) — 참인 값만 받는다. 'true'·1처럼 헐겁게 쓰는 보조 모델이 잦아
    // 세 형태를 다 참으로 친다. 정산은 dayClose 액션의 effects가 (여기선 신고만).
    dayPassed: dayRaw === true || dayRaw === 'true' || dayRaw === 1,
    // 시각 보고 (v1.19.0) — 장면이 끝난 시각 글자 그대로. 읽기·적용은 엔진(outputPhase)이 스키마를 보고 한다
    // (changes 안에 넣어 온 것은 거기서 끌어올린다 — clock이라는 봇 변수가 있을 수 있어 여기선 못 가른다)
    clock: (typeof obj.clock === 'string' && obj.clock.trim()) ? obj.clock.trim().slice(0, 24) : null,
    // 동적 시트 메모·일단락 (v1.27.0) — 정제(허용 이름·60자)는 엔진 outputPhase가
    sheetNotes: (sheetNotesRaw && typeof sheetNotesRaw === 'object' && !Array.isArray(sheetNotesRaw)) ? sheetNotesRaw : null,
    sheetMoment: sheetMomentRaw === true || sheetMomentRaw === 'true' || sheetMomentRaw === 1,
    // VN 무대 (v1.29.0) — 새 장소가 시작되는 문단의 인용. 장소가 정말 바뀌었는지는 엔진 outputPhase가 본다
    sceneMoves: Array.isArray(obj.scene_moves) ? obj.scene_moves : null,
    sceneStart: ((s) => (typeof s === 'string' && s.trim() ? s.trim().slice(0, 100) : null))(obj.scene_start?.place ?? obj.scene_start),   // 단추가 먼저 옮긴 턴의 시작 장소 (v1.77.1)
    moveAt: (typeof obj.move_at === 'string' && obj.move_at.trim()) ? obj.move_at.trim().slice(0, 80) : null,
    truncated: obj.__truncated === true };  // 잘린 응답을 구제한 것 (v1.9.8) — 어댑터가 상태줄·콘솔에 알린다
}

module.exports = {
  initState, clone, reconcileState, makeLookup, applySets, coerce, applyListOps, applyChangesToState, resolveRelativeExpiry, sanitizeSuggestions, sanitizeConflicts, sanitizeDetected, consumeTimeSkips,
  checkpointSlots: cpMod.slotsUsed, // 체크포인트 (v1.11.0) — 편집기 되감기 카드가 쓰는 칸 요약
  gaugeConfig: gaugeMod.gaugeConfig, gaugeMeanInterval: gaugeMod.meanInterval, gaugeStreams: gaugeMod.streams, // 사건 게이지 (v1.14.0) — 편집기 미리보기
  frontIdleSchedule: (f) => frontMod.idleSchedule(frontMod.frontsConfig({ fronts: [f] })?.[0] || { stages: [] }), // 무대 뒤 (v1.12.0) — 편집기 "방치하면"
  sendPhase, outputPhase, earn, failLine, toggleAction, runInstant, castSend, noteDeed, noteHands, autoArmActions, actionAvailability, rollCheck, checkOdds, rollFightRound, findChoiceEvent, pendingChoiceEvent, pickChoice, offstageFired, dayCloseAction,
  dropThoughts, auxFailure, auxMissText,   // 보조가 답하지 못한 응답 (v1.58.0)
  auxRequest, renderTemplate, crewPanel, weekPanel, lockReason, quietIds, quoteSafe, listClockNow, dueClock, dueText, buildAuxPrompt, auxAllowList, auxOutputBudget, auxHasWork, actionGateOpen, parseAuxResponse, extractJsonObject, salvageTruncatedJson, formatHistory, applyChatCommands, commandSpecs,
  isSetupPending, applyPreset, setupPhase, buildSetupPrompt, parseSetupResponse,
  weekdayNow, armFastForward, closeDayAtSend, runFastForward, // 주간 일정 ⏩ 빨리 가기 (v1.28.0)
  DEFAULT_TEXT_MAXLEN, DEFAULT_LIST_MAX_ITEMS, DEFAULT_LIST_ITEM_MAXLEN,
};
