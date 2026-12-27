// 사건 게이지 (rules.randomEvents.gauge) — 보이지 않는 게이지가 차면 사건이 온다 (v1.14.0, 유저 제안 2026-09-27)
//
// 옛 방식(chancePerTurn)은 **턴마다** 한 번 굴린다. 그래서 작중 시간이 아니라 채팅 속도가 빈도를 정했다 —
// 베리디아 실측(보통): 하루에 세 턴을 쓰면 한 해 나쁜 일 26번, 하루 한 턴이면 10번, 닷새에 한 턴이면 2번.
// 항목 쿨다운도 턴이라 하루 세 턴 판에선 같은 사건이 세 배 자주 돌아왔다. 굴림이라 몰리고 비는 폭도 크다(기하 분포).
//
// 게이지 = 숨은 수치 하나(re_gauge, 0~100).
//   - **작중 시간으로 찬다** — 하루당 perDay(시간 체계의 turn_min 기준: 대화만 한 턴은 0, "한 달 뒤"는 한 달치) + 턴당 perTurn.
//     시간 체계가 없으면 한 턴 = 하루. 식이면 매 턴 현 상태로 평가한다 — 서사가 만든 상태(위협·불안·난이도)가 속도를 민다.
//   - 흔들림 jitter — 차는 양에 ×(1−j ~ 1+j). 박자는 있되 달력처럼 딱 맞지는 않게.
//   - **100이 되면 터진다** — 지금 후보(조건·항목 쿨다운 통과) 중 weight 비례로 하나. 게이지는 0으로,
//     그리고 cooldown(날 — 시간 체계가 없으면 턴) 동안은 안 찬다(re_cool).
//   - 후보가 하나도 없으면 **안 찬다** — 재해가 이어지는 동안 모든 사건을 막는 봇이면 그동안 멈췄다가 끝나면 이어서 찬다.
//     막힌 사이에 100을 채워 두었다가 풀리자마자 터뜨리지 않는다.
//   - 서사의 개입은 효과 `{ gauge: 식 }` — 선택지·액션·이벤트가 게이지를 당기거나(+) 늦춘다(−). 0~100으로 잘린다.
//   - 항목 cooldown도 게이지 모드에선 **날** 단위(시간 체계가 있을 때) — 마지막 발동 시각(meta.eventLastAt, epoch 분)으로 잰다.
//   - **징조** (v1.14.1, 유저 "주변에 징조가 있으면 갑자기 터지는 것보다 자연스럽다") — 게이지가 omenAt(기본 80)을 넘으면 다음에 올
//     사건을 **미리 하나 뽑아 둔다**(re_next). 그 사건에 `omen` 글이 있으면 메인 프롬프트에 이유 없는 징후로 깔린다. 100이 되면
//     그 사건이 터진다(그새 조건이 바뀌어 못 오게 됐으면 징조를 거두고 새로 뽑는다). 효과가 게이지를 선 아래로 내리면 징조가 걷힌다.
//     "무언가 온다"를 두루뭉술하게 흘리지 않는 이유: 표에는 좋은 일도 섞여 있다 — 불길한 전조 뒤에 아기가 태어나면 서사가 어긋난다.
//     omen이 없는 사건은 징조 없이 온다(작은 순풍은 갑자기 와도 된다). 한 턴에 선을 건너뛰어 100에 닿으면 징조 없이 터진다(며칠을 건너뛴 사이의 일).
//
// 예약 키 (vars에 산다 — scn_idx·fr_*와 같은 계열. 패널 현황 탭은 스키마 vars만 그리므로 안 보이고,
// 스냅샷·체크포인트 되감기가 같이 되감는다): re_gauge (0~100), re_cool (남은 식힘 — 날 또는 턴), re_next (징조가 가리키는 사건 id, 없으면 '').
// 보조 AI는 못 만진다(allow에 못 올린다). 조건식은 읽는다 — `re_gauge >= 80`으로 전조 지시문을 걸 수 있다.
// 변화 원장에는 안 남긴다 — 변화 로그·하이라이트·보조 원장 어디에도 게이지가 새지 않는다(보이지 않는 게 요점).
//
// **줄기 여럿** (v1.70.0, `rules.randomEvents.streams`) — 게이지 하나로는 종류가 늘수록 서로를 밀어냈다. 바이오로이드에서 사람 사건을 더하면
// 공장 사건이 그만큼 줄고, 식구가 늘면 사람마다의 사건이 표를 다 차지했다. 줄기마다 제 게이지로 차고 제 표(항목의 stream)에서 뽑는다.
//   - 안 적은 항목은 본 줄기(위의 gauge)다. 키는 re_gauge_<id> · re_cool_<id> · re_next_<id>.
//   - 한 턴에는 하나만 터진다 — 겹치면 나중 줄기는 찬 채 기다린다. gap(날)을 주면 줄기가 달라도 그만큼 띄운다.
//   - ff: false면 ⏩ 빨리 가기로 건너뛴 날은 안 세고, 그 줄기 때문에 멈추지도 않는다 — 곁에 있어야 뜻이 있는 사람 사건용.

const { evaluate } = require('./expr');

const GAUGE_KEY = 're_gauge';
const COOL_KEY = 're_cool';
const NEXT_KEY = 're_next';
const GAUGE_MAX = 100;
const DEFAULT_JITTER = 0.5;
const DEFAULT_OMEN_AT = 80;
const RESERVED = [GAUGE_KEY, COOL_KEY, NEXT_KEY];

const isRate = (x) => typeof x === 'number' || (typeof x === 'string' && x.trim() !== '');
// 부동소수 찌꺼기 정리 — 99.99999999 때문에 100 문턱이 한 턴 늦지 않게
const tidy = (v) => Math.round(v * 1e6) / 1e6;

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const keysOf = (id) => (id ? { G: `${GAUGE_KEY}_${id}`, C: `${COOL_KEY}_${id}`, N: `${NEXT_KEY}_${id}` } : { G: GAUGE_KEY, C: COOL_KEY, N: NEXT_KEY });
const extrasOf = (schema) => (Array.isArray(schema?.rules?.randomEvents?.streams) ? schema.rules.randomEvents.streams : []).filter((s) => isObj(s) && typeof s.id === 'string' && s.id);
/** 그 항목의 줄기 id — 안 적었거나 없는 줄기면 본 줄기('') */
const streamIdOf = (schema, ev) => (ev && typeof ev.stream === 'string' && extrasOf(schema).some((s) => s.id === ev.stream) ? ev.stream : '');
/** 이 봇이 쓰는 예약 키 전부 — 줄기가 없으면 옛 셋 그대로 */
const reservedOf = (schema) => [...RESERVED, ...extrasOf(schema).flatMap((s) => Object.values(keysOf(s.id)))];

/** 정규화된 게이지 설정 — 없으면 null (옛 방식 chancePerTurn). 검증은 validate 몫, 여기는 방어 정규화만 */
function gaugeConfig(schema) {
  const g = schema?.rules?.randomEvents?.gauge;
  return isObj(g) ? normalize(schema, g, '') : null;
}

/** 줄기 전부 (v1.70.0) — [{ id, keys, cfg, ff }]. 첫째가 본 줄기, 게이지가 꺼져 있으면 빈 배열 */
function streams(schema) {
  const main = gaugeConfig(schema);
  if (!main) return [];
  return [{ id: '', keys: keysOf(''), cfg: main, ff: true }, ...extrasOf(schema).map((s) => ({ id: s.id, keys: keysOf(s.id), cfg: normalize(schema, s, s.id), ff: s.ff !== false }))];
}
/** 줄기가 달라도 사건 사이에 띄우는 날(시간 체계가 없으면 턴) — 줄기가 여럿일 때만 */
const gapOf = (schema) => { const n = Number(schema?.rules?.randomEvents?.gap); return extrasOf(schema).length && Number.isFinite(n) && n > 0 ? n : 0; };

function normalize(schema, g, id) {
  const j = Number(g.jitter);
  const cd = Number(g.cooldown);
  // 징조 선 — 명시하면 그 값, 아니면 그 줄기의 표에 omen이 하나라도 있을 때 80. 0 또는 false면 끈다
  const table = (Array.isArray(schema.rules.randomEvents.table) ? schema.rules.randomEvents.table : []).filter((e) => streamIdOf(schema, e) === id);
  const oa = Number(g.omenAt);
  const omenAt = g.omenAt === false || g.omenAt === 0 ? null
    : (g.omenAt != null && Number.isFinite(oa) ? Math.max(1, Math.min(GAUGE_MAX - 1, oa))
      : (table.some((e) => e && typeof e.omen === 'string' && e.omen.trim()) ? DEFAULT_OMEN_AT : null));
  return {
    omenAt,
    perDay: isRate(g.perDay) ? g.perDay : 0,
    perTurn: isRate(g.perTurn) ? g.perTurn : 0,
    jitter: g.jitter == null ? DEFAULT_JITTER : (Number.isFinite(j) ? Math.max(0, Math.min(1, j)) : DEFAULT_JITTER),
    cooldown: Number.isFinite(cd) && cd > 0 ? cd : 0,
  };
}

/** 진행 중 세이브에 나중에 켜도 안전하게 — 없는 키만 0으로 */
function ensureGaugeKeys(schema, vars) {
  for (const { keys: { G, C, N } } of streams(schema)) {
    if (typeof vars[G] !== 'number') vars[G] = 0;
    if (typeof vars[C] !== 'number') vars[C] = 0;
    if (typeof vars[N] !== 'string') vars[N] = '';
  }
}

/**
 * 메인 프롬프트 징조 블록 — 뽑아 둔 다음 사건에 omen이 있을 때만. 사건 이름·무엇의 징조인지는 싣지 않는다(글만).
 * @param render {변수} 치환기 (엔진이 renderTemplate을 물려 준다)
 */
function omenInjectionText(schema, vars, render = (x) => x) {
  const texts = streams(schema).map(({ keys: { N } }) => {
    const id = typeof vars?.[N] === 'string' ? vars[N] : '';
    const ev = id ? (schema.rules.randomEvents.table || []).find((e) => e && e.id === id) : null;
    return ev && typeof ev.omen === 'string' ? ev.omen.trim() : '';
  }).filter(Boolean);
  if (!texts.length) return '';
  return '[징조 — 곧 무슨 일이 닥친다]\n'
    + '아래는 그 일이 오기 전 주변에 비치는 겉모습이다. 무엇의 징조인지는 너도 모른다 — 이유를 짓거나 설명하지 말고, '
    + '일이 벌어지게 하지도 마라. 풍경·사람들의 행동·소문으로 장면 배경에 스치듯 흘려라. 매번 언급할 필요는 없다.\n'
    + texts.map((t) => `- ${render(t)}`).join('\n');
}

const isGaugeEffect = (rule) => !!rule && typeof rule === 'object' && rule.gauge !== undefined;

const rateOf = (r, lookup) => {
  let n = 0;
  try { n = Number(typeof r === 'number' ? r : evaluate(r, lookup, null)); } catch { n = 0; } // 깨진 식은 0 (검증이 미리 잡는다)
  return Number.isFinite(n) ? n : 0;
};

/** 효과 `{ gauge: 식, stream?: 줄기 }` — applySets가 부른다. 0~100으로 자른다. 원장엔 안 남긴다(보이지 않는 게 요점) */
function applyGaugeEffect(schema, vars, rule, lookup, rng) {
  if (!gaugeConfig(schema)) return;
  const { G } = keysOf(streamIdOf(schema, rule));
  let d;
  try { d = Number(evaluate(String(rule.gauge), lookup, rng)); } catch { return; }
  if (!Number.isFinite(d) || d === 0) return;
  vars[G] = tidy(Math.max(0, Math.min(GAUGE_MAX, (Number(vars[G]) || 0) + d)));
}

/**
 * 이번 턴에 차는 양 — perDay × 흐른 날 + perTurn, 흔들림을 곱한다. 음수는 0 (게이지를 되돌리는 건 효과의 몫).
 * @param days 이번 정산에서 흐른 작중 일수 (시간 체계 없으면 1) — 식힘이 도중에 끝난 턴이면 남은 날만
 * @param withTurn perTurn을 얹나 — 식힘으로 시작한 턴은 안 얹는다 (그 턴은 식힘의 몫)
 */
function fillAmount(cfg, lookup, days, rng, withTurn = true) {
  const base = rateOf(cfg.perDay, lookup) * Math.max(0, Number(days) || 0) + (withTurn ? rateOf(cfg.perTurn, lookup) : 0);
  if (!(base > 0)) return 0;
  const k = cfg.jitter > 0 && typeof rng === 'function' ? 1 - cfg.jitter + 2 * cfg.jitter * rng() : 1;
  return base * k;
}

/** 흔들림 없이 평균만 차는 양 — ⏩ 빨리 가기의 사건 날 미리 보기 (v1.28.0). 턴 rng를 안 먹는다 */
function predictFill(cfg, lookup, days, withTurn = true) { return fillAmount(cfg, lookup, days, null, withTurn); }

/** 평균 며칠(턴)에 한 번 터지나 — 식이 아닌 숫자 설정일 때만 (편집기 미리보기용). 후보가 늘 있다고 친 근사 */
function meanInterval(cfg, lookup = () => 0) {
  const perDay = rateOf(cfg.perDay, lookup), perTurn = rateOf(cfg.perTurn, lookup);
  return { perDay, perTurn, days: perDay > 0 ? GAUGE_MAX / perDay + cfg.cooldown : null, turns: perTurn > 0 ? GAUGE_MAX / perTurn : null };
}

module.exports = {
  GAUGE_KEY, COOL_KEY, NEXT_KEY, GAUGE_MAX, DEFAULT_JITTER, DEFAULT_OMEN_AT, RESERVED,
  gaugeConfig, streams, streamIdOf, reservedOf, gapOf, ensureGaugeKeys, isGaugeEffect, applyGaugeEffect, fillAmount, predictFill, meanInterval, omenInjectionText, tidy,
};
