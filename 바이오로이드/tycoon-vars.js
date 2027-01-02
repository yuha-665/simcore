// 바이오로이드 타이쿤 — 스키마 저장 겸 자체 시험. 스키마 본문은 schema.js, 숫자는 numbers.js, 인물은 people.js.
// 설계: docs/design-바이오로이드-세층-타이쿤.md · 계획: docs/plans/2026-12-22-세층-2단계-바이오로이드.md
//
//   node 바이오로이드/balance-sim.js   → 숫자를 고쳤으면 먼저
//   node 바이오로이드/list-assets.js   → 에셋-이름.json (그림 폴더가 있는 PC에서만)
//   node 바이오로이드/tycoon-vars.js   → 바이오로이드-스키마.json (❗가 하나라도 있으면 쓰지 않는다)
const fs = require('fs');
const __P = (...p) => require('path').resolve(__dirname, ...p);
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC;
const { validateSchema } = SC.require('validate');
const assetsMod = SC.require('assets');
const engine = SC.require('engine');
const { seededRng } = SC.require('rng');
const PEOPLE = require('./people');
const { buildSchema, T, CROPS, LARDER, PLOTS, DISHES, PLAIN, EMPTY, MARKETS, MARKETS_BY, GOODS, JOBS, MIX, ITEMS, LOCATION_BG, STAR_BG, WEATHER_BG, INDOOR, ZONES, TRIPS } = require('./schema');
const TOWN = require('./village');
const LV = require('./level'), RENT = Math.round(T.start.debt * T.interest);   // 난이도 넷 · 첫 주 이자

// 오래 걸리는 시험(이름 앞머리) — 줄마다 따로 띄워 나란히 돌린다(한 줄에 여럿이면 그 프로세스가 차례로). PART = 이 프로세스가 맡은 번호. 무엇이 오래 걸리는지는 TYCOON_TIME=1
const SLOW = ['시세와 주문을 보고 품목을 바꾸는 12주', '자연 · 휴양을 다 연 10주', '굴림이 숫자표와 맞는다', '10주 판매 수입이 모의실험과', '한여름 여덟 주', '새 시설과 재조정까지 넣은 10주', '하드코어 10주', '지옥 10주', '철 뽑기', '세 해를 살며',
  '랜덤 사건 — 하나씩', ['특급 — 숙련도', '방송 후원 — 하루', '시설 열다섯'], ['60주를 돌려', '한 해를 통째로', '뽑기 — 될 사람', '무너진 판에서'],
  ['한 달 — 한 푼도', '첫 주는 정해 둔'], ['마을에서 온 일 — 고르면', '첫 말이 하루 마감이어도'], ['징수에서 돌아온다', '미리보기 = 실제'], ['다섯 품목 · 어중간한', '구제 대출 — 쓸수록', '컨디션 100이면']].map((x) => [].concat(x));
const PART = process.env.TYCOON_PART != null ? Number(process.env.TYCOON_PART) : null;
const parts = PART != null ? [] : SLOW.map((_, i) => new Promise((done) => {
  require('child_process').execFile(process.execPath, [__filename], { env: { ...process.env, TYCOON_PART: String(i) } }, (e, out) => done(String(out).split(/\r?\n/).filter((l) => /^  [✓❗] /.test(l))));
}));

let bad = 0;
const ok = (name, cond, got = '') => {
  console.log(`  ${cond ? '✓' : '❗'} ${name}${got !== '' && got != null ? ' → ' + got : ''}`);
  if (!cond) bad++;
};
const J = (x) => JSON.stringify(x);

// ── 그림 이름 — list-assets.js가 뽑은 목록 (번호 붙은 파일 이름 그대로) ──
const NAMES = JSON.parse(fs.readFileSync(__P('에셋-이름.json'), 'utf8'));
const baseOf = (n) => (assetsMod.variantOf(n)?.base ?? n);
// 팩 값 = 번호 뗀 이름에서 인물·의상 칸을 뗀 것. 장면은 단계까지 한 값(cowgirl.hard) — 행위마다 있는 단계가 달라서
const valuesOf = (p, list) => [...new Set(list.map(baseOf))].map((b) => b.slice(`${p.key}.${p.outfit}.`.length));
const READY = PEOPLE.filter((p) => NAMES.people?.[p.key]);   // 그림이 있는 사람만 봇에 들어간다
const PICS = Object.fromEntries(READY.map((p) => [p.key, { face: valuesOf(p, NAMES.people[p.key].face), scene: valuesOf(p, NAMES.people[p.key].scene) }]));

const S = buildSchema(READY, PICS);
// 두 명 봇 — 둘째 그림이 아직 없어도 규칙은 여기서 굴려 본다(그림 값은 첫 사람 것을 빌린다). 파일로 나가지 않는다
const DUO = PEOPLE.slice(0, 2);
const TWO = buildSchema(DUO, Object.fromEntries(DUO.map((p) => [p.key, PICS[p.key] || PICS[PEOPLE[0].key]])));

// ── VN 배경 그림 이름 — 그림 폴더가 없는 PC에서도 시험하게 여기 표로 짓는다 (이름 규칙은 docs/design-VN-무대.md "배경 이름 =") ──
const BG_FULL = ['dock', 'farm', 'millbrook', 'office', 'quarters', 'refinery', 'road', 'tanks'];   // 시간 셋 × 날씨 넷
const BG_ONE = ['bath', 'boiler', 'coop', 'garage', 'kitchen', 'lounge', 'production', 'warehouse'];   // 실내 한 장짜리
const BG_WAIT = {};   // 그림을 기다리는 실내 { 장소: 낱말 } — 오면 BG_ONE으로 옮긴다. 그때까지 무늬 바탕이 맞다
const BG_NAMES = [
  ...BG_FULL.flatMap((p) => ['day', 'evening', 'night'].flatMap((t) => Object.values(WEATHER_BG).map((w) => `bg.${p}.${t}.${w}`))),
  'bg.quarters.dawn',
  ...BG_ONE.map((p) => `bg.${p}`),
].sort();
// 마을 그림 — 맑은 날부터 차례로 만드는 중이라 '있어야 할 목록'이 아니라 '쓸 수 있는 이름'이다. 없는 것은 fallback이 메운다
const TOWN_WORDS = TOWN.LIST.flatMap((p) => { const w = TOWN.bgWord(p); return Array.isArray(w) ? w.map((x) => x.word) : [w]; });
const TOWN_BG = TOWN_WORDS.flatMap((w) => [`bg.${w}`, ...['day', 'evening', 'night'].flatMap((t) => [`bg.${w}.${t}`, ...Object.values(WEATHER_BG).map((x) => `bg.${w}.${t}.${x}`)])]);

// 다른 행성 다섯 곳 — 낮과 밤과 축제 한 장씩(바이오로이드/그림-주문-행성.md)
const STAR_NAMES = Object.values(STAR_BG).flatMap((w) => [`bg.${w}.day.clear`, `bg.${w}.night.clear`, `bg.${w}_fest`]);

// ═══ 턴 도우미 (작업 2부터) ═══
let turnNo = 0;
/** 월~토 한 가지로 채운 식단 — 비우면 사료 */
const menu = (dish = EMPTY) => Object.fromEntries([1, 2, 3, 4, 5, 6].map((k) => [`menu_${k}`, dish]));
/** 첫 화면 그대로 — 4월 1일 일요일 아침, 아직 시작 전 */
function arrive(schema, vars = {}) {
  const st = engine.initState(schema);
  st.meta.setupDone = true;
  Object.assign(st.vars, vars);
  if (schema.achievements) st.ach = { got: Object.fromEntries(schema.achievements.items.map((x) => [x.id, { a: '', t: 0 }])), n: {}, on: {}, now: [], wait: [], tell: [] };   // 업적은 다 이룬 것으로 — 금 업적의 기분 보상이 숫자 시험에 섞이지 않게. 업적 시험은 unfeat으로 비우고 본다
  return st;
}
const unfeat = (st) => { st.ach.got = {}; return st; };
/** 사건 없는 봇 · 조건 사건(첫 시세 · 시작)은 남는다 */
const Q0 = () => { const q = JSON.parse(J(S)); delete q.rules.randomEvents; return q; };
const iga2 = (w) => w + ((w.charCodeAt(w.length - 1) - 0xac00) % 28 ? '이' : '가');
/** 규칙 시험의 출발점 — 첫 월요일(4월 2일) 07:00, 이자 유예도 소질도 없이 600cr. 첫 화면과 첫 달은 arrive로 따로 본다. 첫해의 송년회는 치른 것으로 둔다(ye_seen) — 섣달그믐을 넘기는 숫자 시험이 그 밤에 서지 않게. 송년회 시험은 0으로 되돌리고 본다 */
const MONDAY = { begun: true, debt0: T.start.debt, credits: 600, wk_start: 600, feed: 10, location: '숙소', weather: T.sky.first[0][0], temp: T.sky.first[0][1], ye_seen: 2187 };
function fresh(schema, vars = {}) {
  const st = arrive(schema, { ...MONDAY, [`${PEOPLE[0].id}_apt`]: '없음', ...vars });
  if (!('time_epoch' in vars)) st.vars.time_epoch += 1440 - 60;
  return st;
}
const isInstant = (schema, id) => schema.actions.find((a) => a.id === id)?.instant === true;
/** 지금 누를 수 있나 */
const canDo = (schema, st, id) => (isInstant(schema, id) ? engine.runInstant(schema, st, id).done : !!engine.toggleAction(schema, st, id).armed);
/** 한 턴 — 버튼 무장 · ⏩ 걸기 → 전송 → 응답(보조 변화 changes · 하루 넘김 신고 dayPassed) */
function turn(schema, st, { arm = [], ff = false, changes = {}, dayPassed = false } = {}) {
  let s = st;
  for (const id of arm) {
    if (isInstant(schema, id)) {   // 태블릿 단추 — 누른 차례대로 그 자리에서 처리된다
      const q = engine.runInstant(schema, s, id);
      if (!q.done) throw new Error(`${id} 못 함: ${q.blocked || '?'}`);
      s = q.state;
      continue;
    }
    const r = engine.toggleAction(schema, s, id);
    if (!r.armed) throw new Error(`${id} 못 걸음: ${r.blocked || '?'}`);
    s = r.state;
  }
  if (ff) {
    const r = engine.armFastForward(schema, s, true);
    if (!r.armed) throw new Error(`⏩ 못 걸음: ${r.blocked || '?'}`);
    s = r.state;
  }
  const n = turnNo++;
  const send = engine.sendPhase(schema, s, { rng: seededRng('tycoon', n, 's') });
  const out = engine.outputPhase(schema, send.state, changes, {}, { rng: seededRng('tycoon', n, 'o'), dayPassed });
  return { send, state: out.state };
}

// ═══ 시험 ═══
const ONLY = process.env.TYCOON_ONLY ? new RegExp(process.env.TYCOON_ONLY) : null;   // 시험 몇 개만 — 고치는 동안. 이때는 저장하지 않는다
/** 시험 한 줄 — fn은 [조건, 보여 줄 값]. 던지면 ❗ */
function check(name, fn) {
  if (ONLY && !ONLY.test(name)) return;
  const slow = SLOW.findIndex((l) => l.some((x) => name.startsWith(x)));
  if (PART == null ? slow >= 0 : slow !== PART) return;   // 오래 걸리는 시험은 따로 띄운 제 몫의 프로세스가 돌린다
  if (PART != null) turnNo = 100000 * (PART + 1);          // 굴림이 앞 시험의 개수에 안 흔들리게
  let r; const t0 = Date.now();
  try { r = fn(); } catch (e) { r = [false, '던짐: ' + e.message]; }
  if (process.env.TYCOON_TIME && Date.now() - t0 > 700) console.log(`      ⏱ ${((Date.now() - t0) / 1000).toFixed(1)}초 ${name.slice(0, 40)}`);
  ok(name, !!r[0], r[1]);
}
/** 사건 없는 사본 — 숫자 시험이 사건 날에 서지 않게 */
const quiet = (schema = S) => { const q = JSON.parse(J(schema)); delete q.rules.randomEvents; delete q.rules.events; return q; };
const look = (schema, st, k) => engine.makeLookup(schema, st.vars)(k);
const pick = (schema, st, ks) => Object.fromEntries(ks.map((k) => [k, look(schema, st, k)]));
/** 태블릿 한 화면을 글로 — id가 없으면 홈, slot = 열어 둔 칸 */
function screen(schema, st, id = null, slot = null) {
  const { renderPanelTemplate } = SC.require('render');
  const avail = schema.actions.map((a) => { const r = engine.actionAvailability(schema, st, a); return { id: a.id, label: a.label, armed: false, disabled: !r.ok, reason: r.reason || '' }; });
  const html = SC.require('tablet').renderTabletHtml(SC.require('party').partyView(schema, st, { actionStates: avail }), { tab: id, slot, tpl: (t) => renderPanelTemplate(schema, st, t.template) });
  return html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ');
}
const nights = (schema, st, n) => { let s = st; for (let i = 0; i < n; i++) s = turn(schema, s, { arm: ['sleep'] }).state; return s; };
const when = (schema, st) => look(schema, st, 'weekday') + look(schema, st, 'clock');
const withVars = (st, vars) => { const s = JSON.parse(J(st)); Object.assign(s.vars, vars); return s; };
/** 첫 주 일요일 07:00 상태에 값을 얹는다 — 다음 주 예보는 순한 첫 주 것으로 고정한다(굴림이 살림값을 흔들지 않게) */
const MILD = Object.fromEntries(T.sky.first.flatMap(([w, t], i) => [[`fw_${i + 1}`, w], [`ft_${i + 1}`, t]]));
/** 그 사람이 한 주 동안 제 담당으로 쌓은 숙련 — 일을 했다는 표 */
const GOODS_OF = (st, p) => st.vars[`${p.id}_sk_${GOODS[p.job].v}`];
const sunday = (schema, vars = {}) => withVars(nights(quiet(schema), fresh(quiet(schema)), 6), { ...MILD, ...vars });
const { play } = require('./balance-sim');
const WHO = { likes: PEOPLE[0].likes };   // 모의실험에 아즈키가 좋아하는 재료를 넣는다

console.log('━━ 인물 · 에셋 팩 ━━');
{
  check('검증 오류 0 · 경고 0 (나가는 봇 · 두 명 봇)', () => {
    const v = [S, TWO].map((s) => validateSchema(s));
    return [v.every((x) => !x.errors.length && !x.warnings.length), `${READY.map((p) => p.name).join(' · ')} — ` + J(v.map((x) => [x.errors.slice(0, 2), x.warnings.slice(0, 2)]))];
  });
  check('인물표 — id·key가 안 겹치고 처음부터 있는 사람이 맨 앞 · 그림도 있다', () => {
    const u = (k) => new Set(PEOPLE.map((p) => p[k])).size === PEOPLE.length;
    return [u('id') && u('key') && u('name') && PEOPLE[0].start && READY[0] === PEOPLE[0] && PEOPLE.every((p) => JOBS.includes(p.job)), `그림 있음 ${READY.length}/${PEOPLE.length}`];
  });
  for (const p of READY) check(`${p.name} — 팩 값이 다 실제 그림이고, 안 쓰는 그림이 없다`, () => {
    const files = [...NAMES.people[p.key].face, ...NAMES.people[p.key].scene];
    const set = assetsMod.assetNameSet(files);
    const made = S.assets.packs.filter((k) => k.id.startsWith(p.key)).flatMap((k) => {
      const last = k.slots[2];
      return last.values.map((v) => assetsMod.composeName(k, { who: p.key, outfit: p.outfit, [last.id]: v }));
    });
    const miss = made.filter((n) => !set.has(n)), idle = [...new Set(files.map(baseOf))].filter((b) => !made.includes(b));
    const dup = assetsMod.variantGroups(files).filter((g) => g.wider.length || g.shadowed);
    return [made.length > 0 && !miss.length && !idle.length && !dup.length, `${made.length}종 · 없음 ${miss.slice(0, 3)} · 안 씀 ${idle.slice(0, 3)}`];
  });
  check('팩 쓰임새 — 200자 안, 적힌 이름이 다 실제 값', () => {
    const wrong = TWO.assets.packs.flatMap((k) => [k.usage.length > 200 ? `${k.id} ${k.usage.length}자` : '', ...(/_scene(_off)?$/.test(k.id)
      ? (k.usage.match(/[a-z][a-z_]*(?:\.[a-z]+)?/g) || []).filter((w) => !['normal', 'hard', 'cum'].includes(w) && !k.slots[2].values.includes(w)) : [])]).filter(Boolean);
    return [!wrong.length, wrong.join(', ') || TWO.assets.packs.map((k) => k.usage.length).join('·') + '자'];
  });
}

console.log('━━ 하루 판정 ━━');
{
  const Q = quiet(), day = (vars, sch = Q) => turn(sch, fresh(sch, { ...menu(), ...vars }), { arm: ['sleep'] }).state;   // 요리는 따로 시험한다
  check('새 판 — 월요일 아침, 우유 담당, 쉬는 날 이틀', () => {
    const s = fresh(S), g = [when(S, s), look(S, s, 'today_a'), s.vars.a_rest, look(S, s, 'tod')];
    return [J(g) === J(['월07:00', '우유', '2일', '아침']), J(g)];
  });
  check('컨디션 100이면 불량이 없고, 양 = 기준량 · 값 = 양 × 등급값', () => {
    const wrong = [];
    for (const [job, g] of Object.entries(GOODS)) for (let i = 0; i < 12; i++) {
      const v = day({ a_job: job, a_cond: 100 }).vars, price = { 상급: 0, 보통: 1, 하급: 2 }[v.a_res];
      if (v[g.v] !== T.goods[job].q || v[g.val] !== v[g.v] * T.goods[job].price[price] || v.a_got !== v[g.v] || v.a_did !== job) wrong.push(J([job, v.a_res, v[g.v], v[g.val]]));
    }
    return [!wrong.length, wrong[0] || '다섯 다'];
  });
  check('굴림이 숫자표와 맞는다 — 컨디션 넷 × 기분 넷, 칸마다 600번 (오차 7%p 안)', () => {
    const wrong = [];
    let base = fresh(Q, { ...menu(), a_job: '꿀' });
    const conds = [80, 50, 30, 10], moods = [90, 70, 50, 20], n = 600;
    const E = SC.require('engine'), rng = seededRng('tycoon', 'odds', 1);
    const tally = (vars) => { const c = {}; for (let i = 0; i < n; i++) { const r = E.sendPhase(Q, E.toggleAction(Q, withVars(base, vars), 'sleep').state, { rng }).state.vars.a_res; c[r] = (c[r] || 0) + 1; } return c; };
    for (const [i, c] of conds.entries()) { const got = (tally({ a_cond: c }).불량 || 0) / n, want = T.defect[i][1]; if (Math.abs(got - want) > 0.07) wrong.push(`컨디션 ${c} 불량 ${got.toFixed(2)}≠${want}`); }
    for (const [i, m] of moods.entries()) {
      const t = tally({ a_cond: 100, a_mood: m }), [, hi, mid] = T.grade[i];
      if (Math.abs((t.상급 || 0) / n - hi) > 0.07 || Math.abs((t.보통 || 0) / n - mid) > 0.07) wrong.push(`기분 ${m} ${J(t)}`);
    }
    return [!wrong.length, wrong.join(' / ') || '여덟 칸'];
  });
  check('배정 화면의 확률 = 굴리는 확률 (상태 글에 그대로)', () => {
    const c = engine.crewPanel(S, fresh(S, { a_cond: 50, a_mood: 85 }))[0];
    return [c.info === '컨디션 50 · 기분 85 · 포만 100 · 숙련도 F · 양 100% · 불량 10% · 상급 60%', c.info];
  });
  check('숙련도 — 등급마다 상급 확률이 표대로 오르고, 보통까지 더해도 100을 안 넘는다', () => {
    const o = (i, mood) => { const s = fresh(Q, { a_sk_milk: T.skill.at[i] * 2, a_mood: mood }); return [look(Q, s, 'a_skill'), look(Q, s, 'a_hi'), look(Q, s, 'a_mid')]; }, wrong = [];
    T.skill.names.forEach((n, i) => { for (const [mood, hi, mid] of [[85, 60, 35], [70, 40, 50], [20, 5, 45]]) { const h = Math.min(100, hi + Math.round(T.skill.hi[i] * 100)), g = o(i, mood); if (J(g) !== J([n, h, Math.min(mid, 100 - h)])) wrong.push(J(g)); } });
    const under = look(Q, fresh(Q, { a_sk_milk: T.skill.at[1] * 2 - 1 }), 'a_skill'), other = look(Q, fresh(Q, { a_sk_honey: 140 }), 'a_skill');
    return [!wrong.length && under === 'F' && other === 'F', wrong[0] || T.skill.names.join(' ')];
  });
  check('숙련도 — 만든 품목만 하루에 하나, 소질이 맞으면 1.5배, 불량이면 안 쌓인다 · S에서 멈춘다', () => {
    const g = (vars) => day({ a_cond: 100, ...vars }).vars, a = g({}), b = g({ a_apt: '단백' }), c = g({ a_apt: '당분' }), top = g({ a_sk_milk: 139 }), farm = g({ a_job: '농장' });
    let spoiled = null; for (let i = 0; i < 40 && !spoiled; i++) { const v = day({ a_cond: 5 }).vars; if (v.a_res === '불량') spoiled = v; }
    const got = [a.a_sk_milk, a.a_sk_honey, b.a_sk_milk, c.a_sk_milk, top.a_sk_milk, Object.values(GOODS).map((x) => farm['a_sk_' + x.v]).join(''), spoiled?.a_sk_milk];
    return [J(got) === J([2, 0, 3, 2, 140, '00000', 0]), J(got)];
  });
  check('특급 — 숙련도 S에서만, 상급 셋에 하나쯤 · 값은 특급 값', () => {
    const count = (sk) => { const c = {}; for (let i = 0; i < 400; i++) { const v = engine.sendPhase(Q, engine.toggleAction(Q, fresh(Q, { ...menu(), a_cond: 100, a_mood: 90, a_sk_milk: sk }), 'sleep').state, { rng: seededRng('tycoon', i, 'best') }).state.vars; c[v.a_res] = (c[v.a_res] || 0) + 1; if (v.a_res === '특급' && v.milk_val !== 12 * T.goods.우유.best) c.wrong = v.milk_val; } return c; };
    const a = count(140), b = count(138), share = (a.특급 || 0) / ((a.특급 || 0) + (a.상급 || 0));
    return [!a.wrong && share > 0.25 && share < 0.42 && !b.특급, J([a, b])];
  });
  check('포만 — 끼니를 먹고 난 값이 양을 정한다: 60부터 그대로 · 30부터 4분의 3 · 그 아래 절반', () => {
    const q = (sat, more = {}) => day({ a_cond: 100, a_sat: sat, ...more }).vars;   // 사료 +12
    const g = [q(48).a_got, q(47).a_got, q(18).a_got, q(17).a_got, q(48).a_sat, q(40, { ...menu('콩 스튜') }).a_got, q(48, { feed: 0 }).a_got, q(48, { a_job: '술' }).a_got, q(20, { a_job: '술' }).a_got];
    return [J(g) === J([12, 9, 9, 6, 48 + 12 - 25, 14, 9, 4, 3]), J(g)];
  });
  check('끼니 — 요리한 날은 사료가 안 들고, 사료 먹는 날만 준다 · 담당마다 주는 포만이 표대로', () => {
    const f = (vars) => day({ a_cond: 100, feed: 9, a_sat: 60, ...vars }).vars, use = Object.keys(GOODS).map((j) => 60 + T.fill.사료 - f({ a_job: j }).a_sat), farm = 60 + T.fill.사료 - f({ a_job: '농장' }).a_sat;
    const g = [f(menu('콩 스튜')).feed, f({}).feed, use, farm];
    return [J(g) === J([9, 8, Object.values(T.goods).map((x) => x.food), T.full.farm]), J(g)];
  });
  check('요리 · 정제실 — 고정 수치로 더한다 (콩 스튜 우유 +2 · 정제실 Lv3 +3 / 꿀에 콩 스튜는 0)', () => {
    const q = (vars) => day({ a_cond: 100, ...vars }).vars.a_got;
    const g = [q(menu('콩 스튜')), q({ ...menu('콩 스튜'), upg_refine: 3 }), q({ a_job: '꿀', ...menu('콩 스튜') }), q({ a_job: '꿀', upg_refine: 1 }), q({ a_job: '식수', veg: 3, ...menu('채소 수프') })];
    return [J(g) === J([14, 17, 6, 7, 37]), J(g)];
  });
  check('컨디션 — 우유 −10 · 술 −12 · 식수 −10 · 농장 +5 · 휴식 +20 · 일요일 +10', () => {
    const c = (vars) => day({ a_cond: 60, ...vars }).vars.a_cond - 60;
    const g = [c({}), c({ a_job: '술' }), c({ a_job: '식수' }), c({ a_job: '농장' }), c({ a_job: '우유', a_rest: '2일' })];
    const s = nights(Q, fresh(Q), 2), r = turn(Q, withVars(s, { a_cond: 60 }), { arm: ['sleep'] }).state.vars.a_cond - 60;   // 수요일 = 쉬는 날
    const z = turn(Q, sunday(S, { a_cond: 60 }), { arm: ['sleep'] }).state.vars.a_cond - 60;
    return [J([...g.slice(0, 4), r, z]) === J([-10, -12, -10, 5, 20, 10]), J([...g.slice(0, 4), r, z])];
  });
  check('농장 — 사료 +4포대(맑은 날 +5), 창고엔 안 들어간다', () => { const v = day({ a_job: '농장', feed: 10, weather: '흐림' }).vars; return [v.feed === 13 && day({ a_job: '농장', feed: 10, weather: '맑음' }).vars.feed === 14 && v.milk === 0 && v.a_res === '—', J([v.feed, v.a_res])]; });
  check('굶주림과 추위 — 포만이 0이면 컨디션 −10 · 기분 −5, 전력이 40 아래면 컨디션 −10', () => {
    const v = day({ a_job: '농장', a_cond: 80, a_mood: 50, a_sat: 10, feed: 0, owed: 50, power: 45 }).vars, w = day({ a_job: '식수', a_cond: 80, a_mood: 50, a_sat: 40, feed: 0, owed: 50, power: 45 }).vars, x = day({ a_job: '식수', a_cond: 80, a_sat: 40, feed: 0, power: 45 }).vars;
    const g = [v.a_cond, v.a_sat, v.a_mood, w.a_cond, w.a_sat, x.a_cond];
    return [J(g) === J([80 + 5 - 10 - 10, 0, 50 + 1 - 5, 80 - 10 - 10, 23, 70]), J(g)];
  });
  check('쓰러짐 — 정확히 사흘 쉬고, 그 사이 담당을 바꿔도 일을 못 한다 (검토 초점 4)', () => {
    let s = turn(Q, fresh(Q, { a_cond: 8, a_rest: '0일' }), { arm: ['sleep'] }).state;
    const log = [s.vars.a_down];
    s = withVars(s, { a_job: '꿀' });
    for (let i = 0; i < 4; i++) { s = turn(Q, s, { arm: ['sleep'] }).state; log.push(s.vars.a_did); }
    return [J(log) === J([3, '쓰러짐', '쓰러짐', '쓰러짐', '꿀']) && s.vars.honey >= 0, J(log)];
  });
  check('기분 — 돌봄을 더하고 밤마다 보통으로 조금 돌아간다', () => {
    const m = (vars) => day({ a_cond: 100, ...vars }).vars, a = m({ a_mood: 50 }), b = m({ a_mood: 50, a_care: 3 }), c = m({ a_mood: 90, a_care: 0 }), d = m({ a_mood: 30 });
    const g = [a.a_mood, b.a_mood, c.a_mood, d.a_mood, b.a_care];
    return [J(g) === J([46, 49, 83, 28, 0]), J(g)];
  });
  check('하루 돌봄은 여러 턴에 걸쳐도 +3까지 · 친밀도는 따로', () => {
    let s = fresh(S); for (let i = 0; i < 4; i++) s = turn(quiet(), s, { changes: { a_care: 2, a_int: 1 } }).state;
    return [s.vars.a_care === 3 && s.vars.a_int === 14, J([s.vars.a_care, s.vars.a_int])];
  });
  check('새 시설과 재조정까지 넣은 10주 — 모의실험과 6% 안 (우유 · 이틀 휴식 · 날마다 대화 · 욕실 · 휴게실 · 생산실 Lv3 · 첫 일요일에 단백 재조정)', () => {
    const up = { upg_bath: 3, upg_lounge: 3, upg_made: 3 }; let sum = 0; const runs = 24;
    for (let r = 0; r < runs; r++) {
      let s = fresh(Q, { plot_3: '콩', ...up, tank_pick: '아즈키', mix_pick: '단백' });
      for (let d = 0; d < 70; d++) {
        const sun = look(Q, s, 'weekday') === '일';
        if (sun) sum += s.vars.milk_val;
        let st = withVars(s, { feed: 50, owed: 0, power: 100, a_care: 3, ...(sun ? { milk: 0, milk_val: 0 } : {}) });
        if (d === 6) { const bean = st.vars.bean; st = withVars(engine.runInstant(Q, withVars(st, { bean: 6 }), 'tune_a').state, { bean: Math.max(0, bean - 6) }); }
        s = engine.sendPhase(Q, engine.toggleAction(Q, st, 'sleep').state, { rng: seededRng('tycoon', r * 1000 + d, 'new') }).state;
        delete s.meta.firedThisSend; s = engine.outputPhase(Q, s, {}, {}, { rng: seededRng('tycoon', d, 'o') }).state;
      }
      if (s.vars.a_apt !== '단백') return [false, '재조정이 안 됐다'];
    }
    let sim = 0; for (let i = 0; i < 400; i++) sim += play(i * 7919 + 13, { weeks: 10, rest: 2, care: true, buy: 'none', pick: '우유', plain: true, who: [WHO], plots: ['콩', '콩', '콩'], lv: { 욕실: 3, 휴게실: 3, 생산실: 3 }, tune: { at: 0, mix: '단백' } }).sold;
    const a = sum / runs, b = sim / 400;
    return [Math.abs(a / b - 1) < 0.06, `봇 ${Math.round(a)} · 모의실험 ${Math.round(b)}`];
  });
  check('10주 판매 수입이 모의실험과 6% 안 (우유 · 이틀 휴식 · 대화 없음 · 콩 스튜 · 좋아하는 재료까지)', () => {
    let sum = 0; const runs = 24;
    for (let r = 0; r < runs; r++) {
      let s = fresh(Q, { plot_3: '콩' });
      for (let d = 0; d < 70; d++) {
        const st = withVars(s, { feed: 50, owed: 0, power: 100, ...(look(Q, s, 'weekday') === '일' ? { milk: 0, milk_val: 0 } : {}) });
        if (look(Q, s, 'weekday') === '일') sum += s.vars.milk_val;
        s = engine.sendPhase(Q, engine.toggleAction(Q, st, 'sleep').state, { rng: seededRng('tycoon', r * 1000 + d, 'sim') }).state;
        delete s.meta.firedThisSend; s = engine.outputPhase(Q, s, {}, {}, { rng: seededRng('tycoon', d, 'o') }).state;
      }
    }
    let sim = 0; for (let i = 0; i < 400; i++) sim += play(i * 7919 + 13, { weeks: 10, rest: 2, care: false, buy: 'none', pick: '우유', plain: true, who: [WHO], plots: ['콩', '콩', '콩'] }).sold;
    const a = sum / runs, b = sim / 400;
    return [Math.abs(a / b - 1) < 0.06, `봇 ${Math.round(a)} · 모의실험 ${Math.round(b)}`];
  });
  for (const hard of ['하드코어', '지옥']) check(`${hard} 10주 — 판매 수입이 모의실험과 6% 안 (생산량 · 지치는 속도 · 품질표 · 숙련도까지)`, () => {
    let sum = 0; const runs = 24;
    for (let r = 0; r < runs; r++) {
      let s = fresh(Q, { plot_3: '콩', difficulty: hard, market: '평소 값' });
      for (let d = 0; d < 70; d++) {
        const st = withVars(s, { feed: 50, owed: 0, power: 100, ...(look(Q, s, 'weekday') === '일' ? { milk: 0, milk_val: 0 } : {}) });
        if (look(Q, s, 'weekday') === '일') sum += s.vars.milk_val;
        s = engine.sendPhase(Q, engine.toggleAction(Q, st, 'sleep').state, { rng: seededRng('tycoon', r * 1000 + d, hard) }).state;
        delete s.meta.firedThisSend; s = engine.outputPhase(Q, s, {}, {}, { rng: seededRng('tycoon', d, 'o') }).state;
      }
    }
    let sim = 0; for (let i = 0; i < 400; i++) sim += play(i * 7919 + 13, { weeks: 10, rest: 2, care: false, buy: 'none', pick: '우유', plain: true, who: [WHO], plots: ['콩', '콩', '콩'], hard: { ...LV.ALL[hard], weekly: false, bad: 0 } }).sold;
    const a = sum / runs, b = sim / 400;
    return [Math.abs(a / b - 1) < 0.06, `봇 ${Math.round(a)} · 모의실험 ${Math.round(b)}`];
  });
}

console.log('━━ 한 주 · ⏩ · 자정 ━━');
{
  const Q = quiet();
  check('🌙 여섯 번과 ⏩ 한 번 — 같은 요일에 서고, 같은 날 일하고 쉰다 (검토 초점 3)', () => {
    const start = fresh(Q, { ...menu(), a_cond: 100, a_mood: 50 });
    const a = nights(Q, start, 6), r = turn(Q, start, { ff: true }), b = r.state;
    const g = (s) => pick(Q, s, ['weekday', 'milk', 'a_cond', 'a_mood', 'a_sat', 'feed', 'owed', 'a_sk_milk']);
    return [J(g(a)) === J(g(b)) && a.vars.milk === 12 * 3 + 9 && r.state.meta.ffRan.stop === 'settle' && when(Q, a) === '일07:00', J([g(a), g(b)])];
  });
  check('⏩ 날 줄 — 한 일과 늘고 준 것이 보이고 장부용 변수는 안 보인다', () => {
    const p = String(turn(Q, fresh(Q, { a_cond: 100 }), { ff: true }).send.promptBlock), l = p.split('\n').find((x) => x.startsWith('[월]')) || '';
    const miss = ['아즈키 우유', '우유 +14', '컨디션 -10'].filter((w) => !l.includes(w));
    return [!miss.length && !/굴림|방금|우유 값|숙련|쌓인/.test(p.split('\n').filter((x) => /^\[[월화수목금토]\]/.test(x)).join(' ')), l];
  });
  check('⏩ 멈춘 까닭이 사람 말로', () => {
    const why = (vars, sch = S) => engine.armFastForward(sch, fresh(sch, vars), true).blocked || '';
    const got = [why({ feed: 0, ...menu() }), why({ owed: 50, power: 30 }), why({ feed: 0 }), why({ a_cond: 10 }), why({ a_sat: 5 }), why({ b_in: true, b_cond: 10 }, TWO), why({ b_cond: 10 }, TWO)];
    const want = ['사료', '공과금', '', '아즈키가 지쳤다', '아즈키가 굶주렸다', '카나타가 지쳤다', ''];
    return [want.every((w, i) => (w ? got[i].includes(w) : got[i] === '')), got.join(' / ')];
  });
  check('자정을 넘긴 장면은 밤에 멈추고, 날이 새면(day_passed) 정산하고 이튿날 아침', () => {
    let s = fresh(Q, { ...menu(), a_cond: 100 });
    for (const m of [720, 270, 120, 120]) s = turn(Q, s, { changes: { skip_min: m } }).state;
    const n = turn(Q, s, { changes: { skip_min: 60 }, dayPassed: true }).state;
    const g = [look(Q, s, 'weekday') + look(Q, s, 'tod'), s.vars.milk, when(Q, n), n.vars.milk];
    return [J(g) === J(['월밤', 0, '화07:00', 12]), J(g)];
  });
  check('때 이름 — 경계 시각마다', () => {
    const { EPOCH_KEY } = SC.require('time');
    const got = [7, 10, 11, 13, 14, 16, 17, 19, 20, 23].map((h) => { const s = fresh(S); s.vars[EPOCH_KEY] += (h - 7) * 60; return look(S, s, 'tod'); }).join(' ');
    return [got === '아침 아침 낮 낮 오후 오후 저녁 저녁 밤 밤', got];
  });
}

console.log('━━ 두 사람 · 배양 ━━');
{
  const Q = quiet(TWO), both = { ...menu(), b_in: true, a_cond: 100, b_cond: 100, a_mood: 50, b_mood: 50 };
  check('둘이 같은 품목 — 둘 다 정산되고 용량은 합쳐서 잰다 (검토 초점 1)', () => {
    const a = turn(Q, fresh(Q, { ...both, b_job: '우유' }), { arm: ['sleep'] }).state.vars, b = turn(Q, fresh(Q, { ...both, b_job: '우유', milk: 65 }), { arm: ['sleep'] }).state.vars;
    return [a.milk === 24 && b.milk === 80 && b.a_got === 12 && b.b_got === 3, J([a.milk, b.milk, b.a_got, b.b_got])];
  });
  check('둘이면 사료와 수도비가 둘씩, 전기와 연료비는 그대로', () => {
    const v = turn(Q, fresh(Q, both), { arm: ['sleep'] }).state.vars, g = [v.feed, v.acc_water, v.acc_power, v.acc_heat];
    return [J(g) === J([8, 2 * T.bill.water, T.bill.power, T.bill.heat[0]]), J(g)];
  });
  check('합류 전 — 일정 · 상태창 · 현황 · 보조 요청 · 그림 팩 어디에도 없다 (검토 초점 2)', () => {
    const { renderStatusHtml } = SC.require('render'), s = fresh(TWO);
    const where = {
      일정: J(engine.crewPanel(TWO, s)), 상태창: String(renderStatusHtml(TWO, s)).replace(/<style[\s\S]*?<\/style>/g, ''),
      현황: String(engine.sendPhase(TWO, s, { rng: seededRng('t', 1, 's') }).promptBlock),
      보조: J(engine.buildAuxPrompt(TWO, s, '아즈키가 웃었다.', '안녕', '')),
      그림: J(TWO.assets.packs.filter((k) => assetsMod.packOpen ? assetsMod.packOpen(k, engine.makeLookup(TWO, s.vars)) : !k.when).map((k) => k.id)),
    };
    const leak = Object.entries(where).filter(([, t]) => /카나타|kanata|b_/.test(t)).map(([k, t]) => `${k}: ${(t.match(/.{0,30}(카나타|kanata|b_).{0,30}/) || [])[0]}`);
    return [!leak.length, leak.join(' / ') || '안 보인다'];
  });
  check('합류 뒤 — 같은 다섯 자리에 다 보인다', () => {
    const { renderStatusHtml } = SC.require('render'), s = fresh(TWO, { b_in: true });
    const g = [engine.crewPanel(TWO, s).length === 2, String(renderStatusHtml(TWO, s)).includes('카나타'), String(engine.sendPhase(TWO, s, { rng: seededRng('t', 1, 's') }).promptBlock).includes('카나타: 오늘 꿀'),
      J(engine.buildAuxPrompt(TWO, s, '카나타가 웃었다.', '안녕', '')).includes('b_care')];
    return [g.every(Boolean), J(g)];
  });
  // 🧬 배양조 — 사람 → 배합 → 투입 (docs/design-바이오로이드-배양조.md)
  const LIVE = { feed: 60, owed: 0, a_cond: 100, a_sat: 100, power: 90 };
  const start = sunday(TWO, { ...LIVE, credits: 3000, bean: 10, beet: 10, veg: 0, meat: 0, tank_pick: '카나타', mix_pick: '당분', ...menu() });
  const put = (st, id) => engine.runInstant(TWO, st, id).state, tank = (s) => [s.vars.grow_who, s.vars.grow_mix, s.vars.grow_left];
  let grown = null;
  check('배양 — 1,650cr와 사탕무 8개를 넣고 열네 밤, 2주 뒤 일요일 아침에 소질을 갖고 합류한다', () => {
    let s = put(start, 'grow_b'); const log = [s.vars.credits, s.vars.beet, s.vars.bean, ...tank(s), look(TWO, s, 'heads')]; let n = 0;
    while (!s.vars.b_in && n < 30) { s = turn(Q, withVars(s, LIVE), { arm: ['sleep'] }).state; n++; }
    grown = s;
    const got = [...log, n, when(TWO, s), ...tank(s), s.vars.b_apt, s.vars.a_apt, look(TWO, s, 'heads')];
    return [J(got) === J([1350, 2, 10, '카나타', '당분', 14, 2, 14, '일07:00', '없음', '—', 0, '당분', '없음', 2]), J(got)];
  });
  check('배양 — ⏩로 두 주를 보내도 같은 아침에 깨어난다', () => {
    let s = turn(Q, put(start, 'grow_b'), { arm: ['sleep'] }).state;
    for (let w = 0; w < 2; w++) { s = turn(Q, withVars(s, LIVE), { ff: true }).state; if (!w) s = turn(Q, withVars(s, LIVE), { arm: ['sleep'] }).state; }
    return [s.vars.b_in === true && s.vars.b_apt === '당분' && when(TWO, s) === '일07:00' && look(TWO, s, 'week') === look(TWO, grown, 'week'), J([s.vars.b_in, s.vars.grow_left, when(TWO, s)])];
  });
  check('탱크 온도 — 전력 40% 아래인 밤은 안 센다. 배양조 Lv1이면 센다', () => {
    const go = (vars) => { const s = turn(Q, withVars(put(start, 'grow_b'), vars), { arm: ['sleep'] }).state; return [s.vars.power, s.vars.grow_left]; };
    const g = [go({ power: 90 }), go({ power: 55, owed: 9 }), go({ power: 54, owed: 9 }), go({ power: 20, owed: 9, upg_tank: 1 })];
    return [J(g) === J([[100, 13], [40, 13], [39, 14], [5, 13]]), J(g)];
  });
  check('투입 조건 — 일요일 · 돈 · 재료 · 빈 탱크 · 고른 사람 · 구제 대출', () => {
    const can = (vars, id = 'grow_b', st = start) => canDo(TWO, withVars(st, vars), id);
    const g = [can({}), can({ credits: 1649 }), can({ beet: 7 }), can({ grow_left: 2, grow_who: '아즈키', grow_mix: '단백' }), can({ tank_pick: '아즈키' }), can({ b_in: true }), can({ relief_owed: 10 }), can({}, 'grow_b', fresh(TWO, { credits: 3000, beet: 10, tank_pick: '카나타', mix_pick: '당분' })),
      can({ tank_pick: '아즈키', relief_owed: 10, credits: 0 }, 'tune_a'), can({ tank_pick: '아즈키', beet: 5 }, 'tune_a'), can({}, 'tune_a')];
    return [J(g) === J([true, false, false, false, false, false, false, false, true, false, false]), J(g)];
  });
  check('배합 다섯 — 저마다 제 재료만 여덟 개 쓰고, 짝이 맞는 품목의 소질이 된다', () => {
    const ids = Object.values(LARDER), wrong = MIX.filter((m) => { const v = put(withVars(start, { mix_pick: m.name, ...Object.fromEntries(ids.map((id) => [id, 10])) }), 'grow_b').vars; return ids.some((id) => v[id] !== (id === LARDER[m.crop] ? 2 : 10)) || T.pair[m.crop] !== m.job || !look(TWO, fresh(TWO, { a_apt: m.name, a_job: m.job }), 'a_fit'); });
    return [!wrong.length && MIX.length === 5, MIX.map((m) => m.name + ' ' + m.crop + ' ' + m.job).join(' · ')];
  });
  check('재조정 — 월·화·수를 탱크에서 쉬고 목요일 아침에 새 소질로 나온다. 사료는 한 몫 · 돈은 안 든다 · 나들이는 안 간다', () => {
    let s = put(withVars(start, { tank_pick: '아즈키', mix_pick: '단백', a_job: '우유', a_rest: '2일', a_cond: 30, trip: '언덕 전망대', weather: '흐림' }), 'tune_a');
    const log = [s.vars.credits, s.vars.bean, look(TWO, s, 'heads')], feed = s.vars.feed; const did = [];
    for (let i = 0; i < 5; i++) { s = turn(Q, s, { arm: ['sleep'] }).state; did.push(s.vars.a_did + s.vars.a_got + (s.vars.went === '—' ? '' : '!')); if (i === 3) log.push(when(TWO, s), s.vars.a_apt, s.vars.grow_who, feed - s.vars.feed, s.vars.a_cond > 80); }
    return [J(log) === J([3000, 4, 1, '목07:00', '단백', '없음', 4, true]) && J(did.slice(0, 4)) === J(['정산날0', '재조정0', '재조정0', '재조정0']) && did[4] === '휴일0!', J([log, did])];   // 목요일(4월 12일)은 항해자의 날이라 쉰다
  });
  check('넣은 뒤에 고르는 칸을 바꿔도 탱크 안은 그대로다', () => {
    let s = withVars(put(start, 'grow_b'), { tank_pick: '아즈키', mix_pick: '수분', grow_left: 1 });
    s = turn(Q, s, { arm: ['sleep'] }).state;
    return [s.vars.b_in && s.vars.b_apt === '당분' && s.vars.a_apt === '없음', J([s.vars.b_in, s.vars.b_apt, s.vars.a_apt])];
  });
  check('배양조 단계 — Lv2 재조정이 하루 준다 · Lv3 재료가 덜 든다', () => {
    const g = [0, 1, 2, 3].map((lv) => { const a = put(withVars(start, { upg_tank: lv, beet: 10 }), 'grow_b').vars, b = put(withVars(start, { upg_tank: lv, beet: 10, tank_pick: '아즈키' }), 'tune_a').vars; return [10 - a.beet, a.grow_left, 10 - b.beet, b.grow_left]; });
    return [J(g) === J([[8, 14, 6, 4], [8, 14, 6, 4], [8, 14, 6, 3], [5, 14, 4, 3]]), J(g)];
  });
  check('합류하는 아침 — 새 식구 통지가 한 번 온다', () => {
    const s = turn(TWO, withVars(sunday(TWO, { feed: 40, owed: 0, power: 90 }), { grow_left: 1, grow_who: '카나타', grow_mix: '당분' }), { arm: ['sleep'] }).state;
    const t = turn(TWO, s, {}).state, has = (x) => J(x.meta.pendingNotifies || []).includes('카나타가 눈을 떴다');
    return [s.vars.b_in === true && has(s) && !has(t), J([s.vars.b_in, has(s), has(t)])];
  });
  check('스물한 명 이상 — 배정과 개인 톡방, 여섯 가지 알림이 마지막 식구까지 있다', () => {
    const size = Math.max(21, READY.length);
    const more = Array.from({ length: size - READY.length }, (_, i) => ({ ...READY[READY.length - 1], id: 'x' + i, name: '새사람' + i, key: 'new' + i, start: false })), all = [...READY, ...more], pics = PICS[READY[READY.length - 1].key];
    const B = buildSchema(all, { ...PICS, ...Object.fromEntries(more.map((p) => [p.key, pics])) }), v = validateSchema(B);
    return [!v.errors.length && B.schedule.crew.length === size && B.messenger.rooms.length === size + 4 &&
      READY.every((p) => ['hello', 'eve', 'call', 'sulk', 'vow', 'air'].every((k) => B.messenger.notices.some((n) => n.id === p.id + '_' + k && n.room === p.id))),
      J([v.errors.slice(0, 3), B.schedule.crew.length, B.messenger.rooms.length, B.messenger.notices.length])];
  });
  check('배양값 — 나간 값은 안 바뀌고, 사람이 늘면 규칙대로 이어진다', () => { const c = T.cost.사람, was = [1650, 2650, 3850, 5200, 6700, 8350, 10150], step = c.slice(2).map((x, i) => x - c[i + 1]); return [c.length === PEOPLE.length - 1 && was.every((x, i) => c[i] === x) && step.every((x, i) => x === 1200 + 150 * i), J(c)]; });
  check('배양값 — 몇 번째 사람인지로 오른다 (셋째는 2,650)', () => { const g = [look(TWO, fresh(TWO), 'grow_cost'), look(TWO, fresh(TWO, { b_in: true }), 'grow_cost')]; return [J(g) === J([1650, 2650]), J(g)]; });
  check('합류 전 — 고르는 칸에 이름을 올려 둬도 보조 요청과 현황에 안 샌다', () => {
    const s = fresh(TWO, { tank_pick: '카나타' }), p = String(engine.sendPhase(TWO, s, { rng: seededRng('t', 1, 's') }).promptBlock) + String(engine.buildAuxPrompt(TWO, s, '아즈키가 웃었다.', '안녕', ''));
    return [!p.includes('카나타'), (p.match(/.{20}카나타.{20}/) || ['없음'])[0]];
  });
  check('배양조 앱 — 무엇을 하는 곳인지, 넣으면 무엇이 좋아지는지 적혀 있다 · 평일이면 단추가 [일요일에 투입]', () => {
    const base = { tank_pick: '아즈키', mix_pick: '단백', bean: 9, credits: 3000 }, sun = screen(TWO, sunday(TWO, base), 'tank'), mon = screen(TWO, fresh(TWO, base), 'tank'), same = screen(TWO, sunday(TWO, { ...base, a_apt: '단백' }), 'tank'), grow = screen(TWO, fresh(TWO, { ...base, tank_pick: '카나타' }), 'tank');
    const miss = [[sun, '새 식구를 깨우거나(배양) 있는 식구의 소질을 바꾼다(재조정)'], [sun, '우유 숙련도가 1.5배 빨리 오르게 된다'], [sun, '재조정 — 소질 바꾸기'], [sun, '투입하기'], [mon, '일요일에 투입'], [same, '이미 우유 소질이다'], [grow, '배양 — 새 식구'], [grow, '일요일에 투입']].filter(([t, w]) => !t.includes(w)).map((x) => x[1]);
    return [!miss.length && !sun.includes('이미 우유') && !/undefined|NaN|[{}]/.test(sun + mon + same + grow), miss.join(' / ') || sun.slice(-300)];
  });
  check('배양조 앱 — 빌 때 · 도는 동안 · 식었을 때, 홈 할 일', () => {
    const a = screen(TWO, start, 'tank', 'mix_pick'), b = screen(TWO, put(start, 'grow_b'), 'tank'), cold = withVars(put(start, 'grow_b'), { power: 20 }), c = screen(TWO, cold, 'tank'), d = screen(TWO, cold), e = screen(TWO, withVars(start, { tank_pick: '아즈키', mix_pick: '단백', b_in: true, b_apt: '당분' }), 'tank', 'tank_pick');
    const miss = [[a, '비어 있음'], [a, '누구를 카나타 배양'], [a, '🔒 수분 채소가 8개 모자란다'], [a, '사탕무 8개'], [a, '1650cr 투입'], [b, '카나타 배양 중'], [b, '14밤 남음'], [b, '붙을 소질 술'], [c, '식음'], [d, '탱크가 식었다'], [e, '아즈키 재조정 · 단백 배합'], [e, '목요일 아침'], [e, '카나타 술 FFFFF']].filter(([t, w]) => !t.includes(w)).map((x) => x[1]);
    return [!miss.length && !b.includes('누구를') && !b.includes('비우기') && !a.includes('비우기') && !/undefined|NaN|[{}]/.test(a + b + c + d + e), miss.join(' / ') || a.slice(0, 200)];
  });
  check('보조는 합류 · 배정 · 재고 · 돈을 못 바꾼다', () => {
    const open = TWO.updater.allow.map((a) => a.id), s = turn(quiet(TWO), fresh(TWO), { changes: { b_in: true, a_job: '술', milk: 99, credits: 9999, b_care: 3 } }).state.vars;
    return [J([...open].sort()) === J(['a_care', 'a_int', 'ask_buyer', 'ask_good', 'ask_qty', 'ask_when', 'b_care', 'b_int', 'cast_fun', 'cat_name', 'location', 'plans', 'skip_min']) && s.b_in === false && s.a_job === '우유' && s.milk === 0 && s.credits === 600 && s.b_care === 0, J(open)];
  });
}

console.log('━━ 🎮 첫 화면 · 시작 · 게임 방법 ━━');
{
  const { renderStatusHtml } = SC.require('render'), vn = SC.require('vn'), startMod = SC.require('start'), { EPOCH_KEY } = SC.require('time');
  const LORE = require('./lore'), [A, B2] = PEOPLE, Q = quiet(), Q2 = JSON.parse(J(TWO)); delete Q2.rules.randomEvents;
  const form = (schema, st) => renderStatusHtml(schema, st, null, null, { uid: 'start', start: true, includeStyle: true, opens: [{ key: 'party', label: schema.party.label, icon: schema.party.icon }] });
  const press = (schema, st, ...ids) => ids.reduce((x, id) => { const r = engine.runInstant(schema, x, id); if (!r.done) throw new Error(id + ' 못 누름: ' + r.blocked); return r.state; }, st);
  const picked = (h) => [...h.matchAll(/sim-hitact-(pick_\w+) st-on/g)].map((m) => m[1]);
  check('첫 화면 — 넷이 하나씩 골라져 있고 [이대로 시작] · [게임 방법] · [태블릿]이 있다. 그림은 다 있는 이름', () => {
    const h = form(S, arrive(S)), faces = [...h.matchAll(/raw::([\w.]+)/g)].map((m) => m[1]), lost = faces.filter((x) => !READY.some((p) => NAMES.people[p.key].face.includes(x)));
    return [J(picked(h)) === J(['pick_who_a', 'pick_hard_2', 'pick_mix_1', 'pick_look_1']) && !h.includes('인수한 사연') && ['sim-hitstart-go', 'sim-hitstart-guide', 'sim-hitopen-party', '소지금 800cr', '사료 30포대', '공과금 161cr', `이자 ${RENT}cr`, `빚 ${T.start.debt.toLocaleString('en-US')}cr`, '처음이면 여기부터', '한 해쯤에 빚을 다 갚는다'].every((w) => h.includes(w)) && faces.length === READY.length && !lost.length
      && !/undefined|NaN|\{(?!\{)[^{}]*[=?][^{}]*\}/.test(h.replace(/<style>[\s\S]*?<\/style>/g, '')) && !h.includes('<summary'), J([picked(h), lost]) + h.slice(-200)];
  });
  check('4월 1일 일요일 아침 — 1주차, 이자 없음, 진입로. 고른 첫 사람은 맡긴 배합의 소질과 담당을 갖고 있다', () => {
    const st = arrive(S), g = pick(S, st, ['month', 'dom', 'weekday', 'week', 'tod', 'interest', 'credits', 'feed', 'location', 'joined', 'a_apt', 'a_job', 'prep', 'paid_label']), mon = nights(Q, st, 1), sun = nights(Q, mon, 6), next = nights(Q, sun, 1);
    return [J(Object.values(g)) === J([4, 1, '일', 1, '아침', 0, 800, 30, '진입로', 1, '단백', '우유', 1, '첫 이자는 5월 6일']) && look(Q, mon, 'week') === 1 && look(Q, sun, 'week') === 1 && look(Q, next, 'week') === 2 && mon.vars.a_did === '정산날' && mon.vars.milk === 0, J([Object.values(g), look(Q, sun, 'week'), look(Q, next, 'week'), mon.vars.a_did])];
  });
  check('첫 화면에서 누르면 바로 바뀐다 — 어떤 차례로 눌러도 같다. 안 고른 사람은 식구가 아니다', () => {
    const ids = ['pick_who_b', 'pick_hard_3', 'pick_mix_3', 'pick_look_2'], a = press(TWO, arrive(TWO), ...ids), b = press(TWO, arrive(TWO), 'pick_mix_5', 'pick_who_b', ...[...ids].reverse(), 'pick_who_a', 'pick_who_b');
    const g = pick(TWO, a, ['a_in', 'b_in', 'b_apt', 'b_job', 'a_apt', 'a_job', 'difficulty', 'gift_who', 'tank_pick', 'credits', 'joined']), h = form(TWO, a);
    return [J(Object.values(g)) === J([false, true, '당분', '술', '없음', A.job, '하드코어', B2.name, B2.name, 800, 1]) && J({ ...a.vars }) === J({ ...b.vars }) && J(picked(h)) === J(ids.map((x) => x)) && ['생산이 10%', '1.5배', '한 해 반은 걸린다'].every((w) => h.includes(w)), J([g, picked(h)])];
  });
  const scatTurn = (bot, st) => { const send = engine.sendPhase(bot, st, { rng: seededRng('scat', 1, 's') }); return { send, state: engine.outputPhase(bot, send.state, {}, {}, { rng: seededRng('scat', 1, 'o') }).state }; };   // turn()은 순번을 같이 써서 뒤 시험의 굴림을 민다
  check('스캇 표현 — 끄면 연료 그림만 목록에서 빠지고 다른 그림이 그 자리에 선다. 다른 그림은 그대로다', () => {
    const all = Object.fromEntries(READY.map((p) => [p.id + '_in', true])), on = arrive(S, all), off = arrive(S, { ...all, scat_on: false }), lk = (s) => engine.makeLookup(S, s.vars), say = (s) => assetsMod.mainInjectionText(S, lk(s));
    const acts = (s) => assetsMod.openPacks(S, lk(s)).filter((k) => !k.id.endsWith('_face')).map((k) => [k.slots[0].values[0], k.slots[2].values]), a = acts(on), b = acts(off);
    const wrong = READY.filter((p, i) => a[i]?.[0] !== p.key || b[i]?.[0] !== p.key || !a[i][1].includes('bowel_movements') || J(a[i][1].filter((v) => v !== 'bowel_movements')) !== J(b[i][1])).map((p) => p.name);
    return [a.length === READY.length && b.length === READY.length && !wrong.length && say(on).includes('연료 bowel_movements,') && say(off).includes('연료 anal_beads,') && !say(off).includes('bowel_movements'), J([wrong, a.length, b.length, say(off).match(/식수[^.]*\./)?.[0]])];
  });
  check('스캇 표현 — 글에는 손대지 않는다. 그림 이름 목록을 빼면 메인과 보조에게 가는 글이 켠 것과 똑같고, 시작하면 잠긴다', () => {
    const go = (id) => { const st = press(Q2, arrive(Q2), id), { send, state } = scatTurn(Q2, st), list = assetsMod.mainInjectionText(Q2, engine.makeLookup(Q2, send.state.vars)), whole = String(send.promptBlock); return { st, state, p: whole.replace(list, '〔그림 목록〕'), cut: list.length > 100 && whole.includes(list), aux: J(engine.buildAuxPrompt(Q2, send.state, '글', '말', '')) }; };
    const a = go('pick_look_1'), b = go('pick_look_2'), later = b.state;
    return [a.st.vars.scat_on === true && b.st.vars.scat_on === false && a.cut && b.cut && a.p.length > 500 && a.p === b.p && a.aux === b.aux && !/스캇|scat/.test(b.p + b.aux) && later.vars.scat_on === false && !engine.runInstant(Q2, later, 'pick_look_1').done, J([a.p.length, a.p === b.p, a.aux === b.aux, later.vars.scat_on])];
  });
  check('스캇 표현 — 하던 채팅(그 칸이 없던 판)은 켜진 채로 이어지고 그림도 그대로다', () => {
    const old = fresh(S); delete old.vars.scat_on; const s = scatTurn(S, old).state, open = assetsMod.openPacks(S, engine.makeLookup(S, s.vars)).map((k) => k.id);
    return [s.vars.scat_on === true && J(open) === J([PEOPLE[0].key + '_face', PEOPLE[0].key + '_scene']), J([s.vars.scat_on, open])];
  });
  check('첫 화면 — 난이도마다 한 주에 나갈 돈과 설명이 바뀐다. 평화에는 이자라는 말이 없음으로만 나온다', () => {
    const see = LV.NAMES.map((_, i) => form(S, press(S, arrive(S), `pick_hard_${i + 1}`)).replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ')), want = [['공과금 126cr', '이자 없음', '이자는 끝까지 없다'], ['공과금 161cr', `이자 ${RENT}cr`, '4월은 이자 없음'], [`이자 ${RENT}cr`, '한 해 반'], ['이자 120cr', '예고 없이', '두 해는']];
    const p = LV.NAMES.map((_, i) => String(turn(Q2, press(Q2, arrive(Q2), `pick_hard_${i + 1}`)).send.promptBlock)), miss = want.flatMap((l, i) => l.filter((w) => !see[i].includes(w)).map((w) => `${LV.NAMES[i]} ${w}`));
    return [!miss.length && p[0].includes('이자는 받지 않는 빚') && !p[0].includes('첫 이자') && p[1].includes(`매주 ${RENT}cr`) && p[3].includes('매주 120cr') && see.every((h) => !/undefined|NaN|\{[^{}]*[=?][^{}]*\}/.test(h)), J(miss) + see[3].slice(0, 200)];
  });
  check('프롤로그 — 첫 말에만 실린다. 고른 사람 · 물려받은 까닭 · 빚이 있고 안 고른 사람의 이름은 없다. 첫 응답 뒤에는 단추가 잠긴다', () => {
    const st = press(Q2, arrive(Q2), 'pick_who_b'), one = turn(Q2, st), p = String(one.send.promptBlock), two = String(turn(Q2, one.state).send.promptBlock), aux = J(engine.buildAuxPrompt(Q2, one.send.state, '글', '말', ''));
    const need = ['[프롤로그]', B2.name + '(우유 소질)', '먼 친척', '줄줄이 포기', '그냥 받기로', '유저가 말할 몫', `빚 ${T.start.debt.toLocaleString('en-US')}cr`, '첫 이자는 5월 6일', B2.intro.slice(0, 12)], miss = need.filter((w) => !p.includes(w));
    return [!miss.length && !p.includes(A.name) && !aux.includes(A.name) && !two.includes('[프롤로그]') && one.state.vars.begun === true && one.state.vars.free_weeks === T.start.free + 1 && !engine.runInstant(Q2, one.state, 'pick_who_a').done && !p.includes('배양조의 물이 빠지고 ' + iga2(B2.name) + ' 눈을 떴다'), J([miss, p.includes(A.name), aux.includes(A.name), one.state.vars.free_weeks]) + (p.match(/.{40}아즈키.{40}/) || [''])[0]];
  });
  check('한 달 — 한 푼도 못 벌어도 네 난이도 모두 4월의 공과금을 다 내고 사료가 안 떨어진다. 이자는 5월 6일부터', () => {
    const got = LV.NAMES.map((_, i) => `pick_hard_${i + 1}`).map((id) => {
      let s = turn(Q0(), withVars(press(Q0(), arrive(Q0()), id), { ...menu() })).state; const paid = [];
      for (let w = 0; w < 5; w++) { s = nights(Q0(), s, 7); if (w < 4) { if (s.vars.owed) s = turn(Q0(), s, { arm: ['pay_interest'] }).state; paid.push([look(Q0(), s, 'dom'), s.vars.owed, s.vars.interest_paid]); } }
      return { left: s.vars.credits, feed: s.vars.feed, late: s.vars.late, debt: s.vars.debt, day: `${look(Q0(), s, 'month')}/${look(Q0(), s, 'dom')}${look(Q0(), s, 'weekday')}`, rent: look(Q0(), s, 'interest'), paid };
    });
    return [got.every((g, i) => g.left >= 0 && g.feed >= 0 && g.late === 0 && g.debt === T.start.debt && g.day === '5/6일' && g.rent === [0, RENT, RENT, 120][i] && g.paid.every((x) => x[1] === 0)), J(got)];
  });
  check('첫 말이 하루 마감이어도 이자는 같은 날(5월 6일)부터 — 하던 판(4월 10일)에는 유예도 프롤로그도 안 생긴다', () => {
    const bot = Q0(), s1 = turn(bot, arrive(bot), { arm: ['sleep'] }).state, first = (s) => { let x = s; for (let i = 0; i < 60; i++) { if (look(bot, x, 'weekday') === '일' && look(bot, x, 'interest') > 0) return `${look(bot, x, 'month')}/${look(bot, x, 'dom')}`; x = nights(bot, x, 1); } return '없음'; };
    const old = fresh(S); delete old.vars.begun; delete old.vars.free_weeks; delete old.vars.start_who; old.vars[EPOCH_KEY] += 8 * 1440; const r = turn(S, old);
    return [first(s1) === '5/6' && first(turn(bot, arrive(bot)).state) === '5/6' && look(S, r.send.state, 'interest') === RENT && !String(r.send.promptBlock).includes('[프롤로그]') && r.state.vars.free_weeks === 0, J([first(s1), look(S, r.send.state, 'interest'), r.state.vars.free_weeks])];
  });
  check('안 고른 아즈키도 나중에 배양조에서 깨어난다 · 첫 사람은 깨어남 알림이 또 안 온다', () => {
    const st = turn(Q2, press(Q2, arrive(Q2), 'pick_who_b')).state, sun = withVars(nights(Q2, st, 7), { credits: 5000, bean: 9, tank_pick: A.name, mix_pick: '단백', free_weeks: 9 });
    let s = engine.runInstant(Q2, sun, 'grow_a'); if (!s.done) return [false, s.blocked]; s = s.state; const b0 = J(st.meta.pendingNotifies || []);
    let woke = false; for (let i = 0; i < 16 && !woke; i++) { s = turn(Q2, withVars(s, { power: 100, owed: 0, feed: 50 }), { arm: ['sleep'] }).state; woke = J(s.meta.pendingNotifies || []).includes('아즈키가 눈을 떴다'); }
    return [woke && s.vars.a_in === true && s.vars.b_in === true && !b0.includes('눈을 떴다') && !s.meta.firedOnce.b_wake, J([woke, s.vars.a_in, b0.slice(0, 120)])];
  });
  check('게임 방법 — 사람마다 같은 수의 장면, 그림 · 장소가 다 있고 이름표가 붙는다. 값이 다 채워진다', () => {
    const cfg = vn.vnConfig(S), all = new Set(READY.flatMap((p) => NAMES.people[p.key].face)), set = assetsMod.assetNameSet([...all, ...BG_NAMES]), places = new Set(S.vars.find((v) => v.id === 'location').enum), log = [];
    for (const p of READY) {
      const st = press(S, arrive(S), 'pick_who_' + p.id), lk = engine.makeLookup(S, st.vars), pages = startMod.guidePages(S, lk), text = startMod.guideText(S, lk, (t) => String(engine.renderTemplate(t, lk))), sc = vn.stateScene(S, cfg, st, { makeLookup: engine.makeLookup, mapView: SC.require('map').mapView });
      const r = vn.renderVnMessage(text, { cfg, n: 0, assetSet: set, picks: new Map(), packs: S.assets.packs, startWords: sc.words, startPlace: sc.place, endWords: sc.words, endPlace: sc.place, cueScenes: (l) => l.map((c) => vn.stateScene(S, cfg, vn.cueState(S, cfg, st, c), { makeLookup: engine.makeLookup, mapView: SC.require('map').mapView })), prevChars: [], statusHtml: '', buttons: [], fs: null });
      const bad2 = pages.filter((g) => !set.has(g.img) || !places.has(g.cue)).map((g) => g.img + '/' + g.cue), tags = (r.html.match(/class="sim-vn-who"/g) || []).length, long = pages.map((g) => String(engine.renderTemplate(g.text, lk)).replace(/<[^>]+>/g, '').length).filter((x) => x > 190);
      if (bad2.length || long.length || pages.length !== require('./guide').PAGES.length || r.pages.length !== pages.length || tags !== pages.length || /undefined|NaN|\{[^{}]*[a-z_]+[^{}]*\}(?!\})/.test(text) || !text.includes('5월 6일')) log.push([p.name, bad2, long, pages.length, r.pages.length, tags]);
    }
    return [!log.length, J(log) + ` 장면 ${require('./guide').PAGES.length} × ${READY.length}명`];
  });
  check('태블릿 — 시작 전에는 [시작 설정] 앱이 있고 고른 것에 ✓, 시작하면 사라진다. [게임 방법] 앱은 늘 있다', () => {
    const st = press(S, arrive(S), 'pick_hard_3'), home = screen(S, st), app = screen(S, st, 'begin'), after = screen(S, turn(quiet(), st).state), help = screen(S, fresh(S), 'help');
    return [home.includes('시작 설정') && home.includes('게임 방법') && app.includes('난이도 · 🔥 하드코어') && (app.match(/✓ 고름/g) || []).length === 4 && screen(S, fresh(S)).indexOf('시작 설정') < 0 && help.includes('빚') && help.includes('5월 6일') && !/undefined|NaN|[{}]/.test(app + help + home), J([(app.match(/✓ 고름/g) || []).length, after.includes('시작 설정')]) + help.slice(0, 160)];
  });
  check('태블릿 — 홈의 앱은 넓은 화면에서 한 줄에 다섯이고, 다 열린 판에서도 다섯 줄 안이다(넘기면 홈에 스크롤이 생긴다 — skin.js의 HOME_COLS · HOME_ROWS)', () => {
    const { HOME_COLS, HOME_ROWS } = require('./skin'), home = S.party.tabs.filter((t) => !t.under), play = home.filter((t) => t.when !== 'prep');   // 시작 설정은 시작하면 사라진다
    const rule = S.party.css.includes(`@media (min-width:1200px){.sct .sct-apps{grid-template-columns:repeat(${HOME_COLS},minmax(0,1fr))}}`);
    return [rule && home.length - play.length === 1 && play.length <= HOME_COLS * HOME_ROWS, `앱 ${play.length}개 · 자리 ${HOME_COLS * HOME_ROWS}칸`];
  });
  check('식구가 다 모여도 — 한 주가 끝까지 돌고, 저마다 제 일을 하고, 톡방 · 시트의 말투 · 게임 방법 대사 · 첫인사가 사람마다 있다', () => {
    const Q6 = quiet(), in6 = Object.fromEntries(READY.flatMap((p) => [[p.id + '_in', true], [p.id + '_job', p.job], [p.id + '_cond', 90]]));
    const s = nights(Q6, fresh(Q6, { ...in6, feed: 200, credits: 5000, upg_store: 3 }), 7), did = READY.map((p) => GOODS_OF(s, p)), v = SC.require('messenger').appView(Q6, turn(Q6, s).state), talk = require('./talk'), G = require('./guide').PAGES;
    // 빠진 칸은 사람과 칸 이름으로 — 새 사람을 넣을 때 무엇을 안 채웠는지 바로 보이게
    const lack = READY.flatMap((p) => [!talk.voiceOf(p) && 'sheet의 말투 줄', !v.rooms.some((r) => r.name === p.name && r.msgs.length) && 'hello', ...G.filter((x) => !x.say[p.id] || !x.face[p.id]).map((x) => `guide 「${x.title}」`), !p.loreKey && 'loreKey', !p.intro && 'intro', !p.tag && 'tag'].filter(Boolean).map((k) => `${p.name}: ${k}`));
    return [look(Q6, s, 'joined') === READY.length && did.every((n) => n > 0) && !lack.length, J([look(Q6, s, 'joined'), did, lack])];
  });
  check('좋아하는 것 — 간식과 용품이 상점에 있고, 재료가 다섯 가운데 있다. 케이크를 좋아하는 사람은 다 같이 먹어도 더 오른다', () => {
    const wrong = READY.filter((p) => !T.shop.간식[p.snack] || !T.shop.용품[p.goods] || !T.pair[p.likes]).map((p) => p.name), who = READY.find((p) => p.snack === '케이크'); if (!who) return [!wrong.length, J(wrong)];
    const s0 = fresh(S, { [who.id + '_in']: true, a_mood: 50, [who.id + '_mood']: 50, it_cake: 1, gift_what: '케이크', gift_who: PEOPLE[0].name }), r = engine.runInstant(S, s0, 'give').state.vars, g = [r.a_mood - 50, r[who.id + '_mood'] - 50];
    return [!wrong.length && J(g) === J([T.shop.간식.케이크.mood, T.shop.간식.케이크.mood + T.shop.like.간식.mood]), J([wrong, g])];
  });
  check('인물 시트는 이름이 나올 때만 — 안 고른 사람의 시트가 따라오지 않게', () => { const l = LORE.filter((e) => e.person); return [l.length === PEOPLE.length && l.every((e) => !e.alwaysActive && e.key.split(',').map((x) => x.trim()).includes(PEOPLE.find((p) => p.key === e.person).name)), J(l.map((e) => [e.person, e.alwaysActive, e.key]))]; });
}

console.log('━━ 🏪 통신판매 · 시설 · 주간 마감 ━━');
{
  const Q = quiet(), party = SC.require('party'), { renderPanelTemplate } = SC.require('render');
  const base = { milk: 40, milk_val: 350, credits: 600, feed: 4 };
  check('출하 — 등급대로 쌓인 값을 그대로 받고 창고가 빈다 · 일요일만', () => {
    const s = turn(Q, sunday(S, base), { arm: ['sell_milk'] }).state.vars, mon = engine.runInstant(Q, fresh(Q, base), 'sell_milk');
    return [s.credits === 950 && s.milk === 0 && s.milk_val === 0 && !mon.done, J([s.credits, s.milk, s.milk_val, mon.blocked])];
  });
  check('사료 — 일요일까지 드는 만큼 시키면 이튿날 아침에 온다. 요리하는 날은 안 센다', () => {
    const s0 = sunday(S, { ...base, ...menu() }), s = turn(Q, s0, { arm: ['buy_supply'] }).state, n = turn(Q, s, { arm: ['sleep'] }).state.vars, cooked = sunday(S, { ...base, ...menu('콩 스튜'), bean: 6 });
    const g = [look(Q, s0, 'lack_feed'), s.vars.credits, s.vars.feed, s.vars.way_feed, s.vars.wk_feed, n.feed, n.way_feed, n.parcel, n.lw_feed, look(Q, cooked, 'lack_feed'), look(Q, fresh(Q, { ...menu(), feed: 0 }), 'lack_feed')];
    return [J(g) === J([4, 600 - 32, 4, 4, 32, 4 - 1 + 4, 0, '사료 4포대', 32, 0, 7]), J(g)];
  });
  check('사료 — 돈이 모자라면 되는 만큼, 빚지지 않는다 (20cr)', () => {
    const s = turn(Q, sunday(S, { ...base, ...menu(), credits: 20 }), { arm: ['buy_supply'] }).state.vars; return [s.way_feed === 2 && s.credits === 4, J([s.credits, s.way_feed])];
  });
  check('누르는 즉시 처리 — 돈 0에서 출하하면 바로 그 돈으로 이자 · 공과금 · 사료를 낼 수 있다 · 한 일은 다음 입력에 한 줄', () => {
    const s0 = sunday(S, { ...base, ...menu(), credits: 0, milk_val: 500 }), owed = s0.vars.owed, before = canDo(Q, s0, 'pay_interest'), t = turn(Q, s0, { arm: ['sell_milk', 'pay_interest', 'buy_supply'] }), s = t.state.vars;
    const l = String(t.send.promptBlock).split('\n').filter((x) => x.startsWith('[한 일]')), again = String(turn(Q, t.state, {}).send.promptBlock).includes('[한 일]');
    return [!before && owed > 0 && s.interest_paid === true && s.owed === 0 && s.credits === 500 - RENT - owed - 32 && l.length === 1 && ['출하했다', '이자와 공과금을 냈다', '사료를 주문했다'].every((w) => l[0].includes(w)) && !again && !String(t.send.promptBlock).includes('[이벤트]'), J([s.credits, owed, l[0]?.slice(0, 120)])];
  });
  check('식수 · 연료도 상품이다 — 등급 값대로 다 판다. 값이 안 적힌 옛 판의 것은 보통 값', () => {
    const s = turn(Q, sunday(S, { ...base, credits: 0, water: 28, water_val: 100, fuel: 10, fuel_val: 0 }), { arm: ['sell_water', 'sell_fuel'] }).state.vars; return [s.water === 0 && s.fuel === 0 && s.credits === 100 + 10 * T.goods.연료.price[1], J([s.credits, s.water, s.fuel])];
  });
  check('공과금 — 토요일 밤에 고지서가 나오고, 일요일에 이자와 한 단추 · 모자라면 공과금만 · 밀린 것은 평일에도', () => {
    const six = T.sky.first.slice(0, 6), want = six.filter(([w]) => w !== '비').length * T.bill.water + 6 * (T.bill.power + T.bill.heat[0]);
    const s = sunday(S, { credits: 600 }), a = turn(Q, s, { arm: ['pay_interest'] }).state.vars, thin = withVars(s, { credits: want + 5 }), b = turn(Q, thin, { arm: ['pay_bill'] }).state.vars, mon = withVars(turn(Q, thin, { arm: ['sleep'] }).state, { credits: 900 });
    const g = [s.vars.owed, look(Q, s, 'bill_acc'), a.credits, a.owed, a.interest_paid, canDo(Q, thin, 'pay_interest'), b.credits, b.owed, b.interest_paid, canDo(Q, mon, 'pay_bill'), canDo(Q, mon, 'pay_interest')];
    return [J(g) === J([want, 0, 600 - RENT - want, 0, true, false, 5, 0, false, true, false]), J(g)];
  });
  check('공과금 — 밀리면 밤마다 전력 −15, 내면 +15. 두 주를 밀리면 고지서가 쌓인다', () => {
    let s = withVars(sunday(S, { ...menu() }), { power: 100, feed: 40 }); const first = s.vars.owed, log = [];
    for (let i = 0; i < 7; i++) { s = turn(Q, s, { arm: ['sleep'] }).state; log.push(s.vars.power); }
    const say = look(Q, s, 'owed_say'), two = s.vars.owed, paid = turn(Q, turn(Q, withVars(s, { credits: 9000 }), { arm: ['pay_bill'] }).state, { arm: ['sleep'] }).state.vars.power;
    return [J(log) === J([85, 70, 55, 40, 25, 10, 0]) && two > first && say.includes('밀린 것 ' + first) && paid === 15, J([log, first, two, say, paid])];
  });
  check('정산서 — 수입 − 지불 = 순수익이고, 처음 돈에 순수익을 더해 투자와 원금을 빼면 지금 돈이다. 일요일 밤에 지난주로 넘어간다', () => {
    const s0 = withVars(sunday(S, { ...base, ...menu(), credits: 3000, wk_start: 3000, order_good: '우유', order_left: 40, order_weeks: 1, way_jelly: 0 }), {}), etc = s0.vars.wk_etc;
    let s = turn(Q, s0, { arm: ['sell_milk', 'pay_interest', 'buy_supply', 'pay_principal'] }).state;
    for (const id of ['upg_store', 'way_choco', 'way_gel']) { const r = party.applyUpgrade(Q, s, id); s = withVars(s, r.changes); }
    const v = s.vars, L = (k) => look(Q, s, k), want = { sell: 350, order: 150, etc, int: RENT, bill: s0.vars.owed, feed: 32, gift: T.shop.간식.초콜릿.cost + T.shop.용품['마사지 젤'].cost, prin: 500 };
    const okRows = Object.entries(want).every(([k, x]) => v['wk_' + k] === x), net = want.sell + want.order + want.etc - want.int - want.bill - want.feed - want.gift;
    const n = turn(Q, s, { arm: ['sleep'] }).state, M = (k) => look(Q, n, k);
    return [okRows && L('wk_net') === net && L('wk_inv') === T.cost.창고[0] && 3000 + net - 500 - T.cost.창고[0] === v.credits && M('lw_net') === net && n.vars.lw_inv === T.cost.창고[0] && M('wk_net') === 0 && n.vars.wk_start === n.vars.credits && M('wk_inv') === 0, J([want, net, L('wk_net'), L('wk_inv'), v.credits, M('lw_net')])];
  });
  check('구제 대출 — 창고를 다 팔아도 사료와 공과금이 안 될 때만, 일요일만. 사료 한 주 치가 차고 고지서가 사라지고, 웃돈까지 갚을 때까지 투자를 못 한다. 현금은 그대로', () => {
    const poor = { milk: 0, milk_val: 0, credits: 2, feed: 0, owed: 100, ...menu() }, s0 = sunday(S, poor), cost = 8 * T.dock[0] + 100, s = turn(Q, s0, { arm: ['relief'] }), v = s.state.vars;
    const can = (x) => canDo(Q, sunday(S, { ...poor, ...x }), 'relief'), g = [can({}), can({ credits: cost }), can({ milk: 40, milk_val: cost }), can({ credits: cost - 1 }), canDo(Q, fresh(Q, poor), 'relief'), canDo(Q, turn(Q, s0, { arm: ['relief'] }).state, 'relief')];
    const P = SC.require('party'), rich = withVars(s.state, { credits: 9000 }), paid = turn(Q, rich, { arm: ['pay_relief'] }).state, buy = (st) => ZONES.map((z) => z.v).concat('upg_refine').map((k) => P.applyUpgrade(S, st, k).ok), grow = (st) => canDo(TWO, sunday(TWO, { tank_pick: '카나타', bean: 10, ...st }), 'grow_b');
    const lock = buy(rich).every((x) => !x) && buy(paid).every(Boolean) && paid.vars.relief_owed === 0 && paid.vars.credits === 9000 - Math.round(cost * T.relief.rates[0]) && !canDo(Q, s.state, 'pay_relief') && !grow({ credits: 9000, relief_owed: 1 }) && grow({ credits: 9000 });
    return [lock && v.relief_owed === Math.round(cost * T.relief.rates[0]) && v.debt === T.start.debt && v.credits === 2 && J([v.feed, v.owed]) === J([8, 0]) && look(Q, s0, 'living_cost') === cost && J(g) === J([true, false, false, true, false, false]) && String(s.send.promptBlock).includes('[한 일]') && screen(S, s0).includes('구제 대출을 받을 수 있다') && screen(S, s0, 'shop').includes('외상으로 받기') && !screen(S, sunday(S, base), 'shop').includes('외상'), J([cost, v.relief_owed, lock, g])];
  });
  check('구제 대출 — 쓸수록 1.5 → 1.75 → 2배에서 멈추고, 8주를 안 빌리면 1.5배로 돌아간다(7주로는 안 된다)', () => {
    const broke = { milk: 0, milk_val: 0, credits: 0, feed: 0, owed: 100, ...menu() }, rates = [], back = [];
    let s = sunday(S, broke);
    for (let i = 0; i < 4; i++) { s = withVars(s, broke); const cost = 8 * T.dock[0] + 100, owed = s.vars.relief_owed; s = engine.runInstant(Q, s, 'relief').state; rates.push((s.vars.relief_owed - owed) / cost); }
    s = turn(Q, sunday(S, broke), { arm: ['relief'] }).state;
    for (let w = 1; w <= 8; w++) { s = nights(Q, withVars(s, { feed: 50, owed: 0 }), 7); back.push(look(Q, s, 'relief_rate')); }
    const say = screen(S, sunday(S, { ...broke, relief_n: 1, relief_calm: 3 }), 'shop');
    return [J(rates) === J([1.5, 1.75, 2, 2]) && J(back) === J([1.75, 1.75, 1.75, 1.75, 1.75, 1.75, 1.75, 1.5]) && look(Q, s, 'weekday') === '일' && say.includes('두 번째라 살림값의 1.75배, 287cr'), J([rates, back]) + (say.match(/살림을 살 돈이.{0,170}/) || [''])[0]];
  });
  check('무너진 판에서 돌아온다 — 둘 다 쓰러지고 굶고 전력이 0이어도, 일요일마다 대출을 쓰면 여섯 주 안에 대출 없이 살고 열네 주 뒤엔 돈이 모인다', () => {
    const D = quiet(TWO), out = [];
    for (let r = 0; r < 4; r++) {
      let s = sunday(TWO, { b_in: true, a_cond: 0, b_cond: 0, a_mood: 0, b_mood: 0, a_sat: 0, b_sat: 0, a_down: 2, b_down: 1, feed: 0, power: 0, credits: 1, milk: 0, milk_val: 0, a_rest: '2일', b_rest: '2일', ...menu('콩 스튜'), bean: 0, plot_1: '콩', plot_2: '콩', plot_3: '콩' }), last = 0;
      for (let w = 1; w <= 14; w++) {
        for (const id of ['deliver', 'sell_milk', 'sell_honey', 'relief', 'pay_interest', 'pay_bill', 'buy_supply', 'pay_relief']) { const q = engine.runInstant(D, s, id); if (q.done) { s = q.state; if (id === 'relief') last = w; } }
        for (let d = 0; d < 7; d++) { const o = engine.sendPhase(D, engine.toggleAction(D, s, 'sleep').state, { rng: seededRng('relief', r * 100 + w * 10 + d, 's') }).state; s = engine.outputPhase(D, o, {}, {}, { rng: seededRng('relief', d, 'o') }).state; }
      }
      out.push([last, s.vars.credits, s.vars.a_cond, s.vars.relief_owed]);
    }
    return [out.every(([w, c, h, o]) => w <= 6 && c > 300 && h > 0 && o === 0), '마지막 대출(주) · 14주 뒤 소지금 · 컨디션 · 외상 ' + J(out)];
  });
  // ── 이자가 밀리면 (collect.js) ── 일요일 안내 → 월요일 독촉장 → 다음 일요일 밤 강제 징수
  const TAKE = (n) => n + Math.round(n * T.collect.fee), LATE = { ...base, ...menu(), late: 1, arrear: RENT, owed: 0 };
  check('이자를 안 내고 일요일 🌙 → 연체 1 · 밀린 이자로 남는다(빚은 그대로) / 내면 0 · 납입 표시 비움 / 완납이면 이자 없음', () => {
    const z = (vars, arm) => turn(Q, sunday(S, { ...base, ...vars }), { arm }).state.vars;
    const a = z({}, ['sleep']), b = z({}, ['pay_interest', 'sleep']), c = z({ debt: 0, owed: 0 }, ['sleep']);
    const g = [a.late, a.arrear, a.debt, a.credits, b.late, b.arrear, b.debt, b.interest_paid, c.late, c.arrear, canDo(Q, sunday(S, { ...base, debt: 0, owed: 0 }), 'pay_interest')];
    return [J(g) === J([1, RENT, T.start.debt, 600, 0, 0, T.start.debt, false, 0, 0, false]), J(g)];
  });
  check('강제 징수 — 독촉장을 받고도 다음 일요일 밤을 넘기면 밀린 이자 · 그 주 이자 · 수수료를 소지금에서 뺀다. 모자라면 마이너스가 되고, 그다음 주는 처음부터다', () => {
    const go = (credits) => turn(Q, sunday(S, { ...LATE, credits, wk_start: credits }), { arm: ['sleep'] }).state, a = go(1000), b = go(300), take = TAKE(2 * RENT), week = nights(Q, withVars(a, { feed: 60 }), 7);
    const g = [a.vars.credits, a.vars.arrear, a.vars.late, a.vars.debt, a.vars.seize_n, look(Q, a, 'seize_sum'), a.vars.lw_int, a.vars.wk_start, b.vars.credits, b.vars.arrear, week.vars.arrear, week.vars.seize_n];
    return [J(g) === J([1000 - take, 0, 2, T.start.debt, 1, take, take, 1000 - take, 300 - take, 0, RENT, 1]) && 300 - take < 0, J(g)];
  });
  check('밀린 이자 내기 — 평일에는 그것만 따로, 일요일에는 이자 · 공과금과 한 단추. 어느 쪽이든 수수료가 없고 징수도 없다', () => {
    const mon = fresh(Q, { ...LATE, credits: 500 }), a = turn(Q, mon, { arm: ['pay_arrear'] }).state.vars, sun = sunday(S, { ...LATE, credits: 900, owed: 100 }), b = turn(Q, sun, { arm: ['pay_interest'] }), n = turn(Q, b.state, { arm: ['sleep'] }).state.vars, thin = sunday(S, { ...LATE, credits: RENT + 10 }), c = turn(Q, thin, { arm: ['pay_arrear', 'sleep'] }).state.vars;
    const g = [a.credits, a.arrear, a.wk_int, canDo(Q, fresh(Q, { ...LATE, credits: RENT - 1 }), 'pay_arrear'), canDo(Q, fresh(Q, base), 'pay_arrear'), look(Q, sun, 'dues'), b.state.vars.credits, b.state.vars.arrear, b.state.vars.wk_int, n.seize_n, n.late, n.arrear, canDo(Q, thin, 'pay_interest'), c.seize_n, c.arrear, c.late];
    return [J(g) === J([500 - RENT, 0, RENT, false, false, 2 * RENT + 100, 800 - 2 * RENT, 0, 2 * RENT, 0, 1, 0, false, 0, RENT, 2]) && String(b.send.promptBlock).includes('밀린 이자 ' + RENT + 'cr'), J(g)];
  });
  check('마이너스 소지금 — 낼 것과 살 것이 모두 잠겨 더 내려가지 않는다. 팔면 메워지고, 굶을 지경이면 구제 대출이 뜬다', () => {
    const P = SC.require('party'), minus = { ...base, credits: -100, owed: 50, b_in: true, relief_owed: 0, gift_who: '아즈키' }, days = [sunday(TWO, minus), fresh(TWO, minus)], leak = [];
    for (const [k, st] of days.entries()) {
      for (const a of TWO.actions.filter((x) => x.instant)) { const r = engine.runInstant(TWO, st, a.id); if (r.done && r.state.vars.credits < -100) leak.push(a.id); }
      for (const t of TWO.party.tabs) for (const it of t.items || []) { const r = it.var && P.applyUpgrade(TWO, st, it.var); if (r?.ok && (r.changes.credits ?? 0) < -100) leak.push(it.var); }
      for (const e of [...TWO.rules.events, ...TWO.rules.randomEvents.table]) for (const c of e.choices || []) { const lk = engine.makeLookup(TWO, st.vars); if ((c.effects || []).some((x) => x.set === 'credits' && /credits - /.test(x.expr)) && (!c.when || SC.require('expr').evaluate(c.when, lk, null))) leak.push(`${e.id}:${c.label.slice(0, 14)}`); }
    }
    const sold = engine.runInstant(TWO, days[0], 'sell_milk').state.vars.credits, poor = sunday(S, { milk: 0, milk_val: 0, credits: -140, feed: 0, owed: 100, ...menu() }), r = engine.runInstant(Q, poor, 'relief');
    return [!leak.length && sold === 250 && r.done && r.state.vars.credits === -140 && r.state.vars.feed === 8, J([leak, sold, r.done && r.state.vars.credits])];
  });
  check('징수에서 돌아온다 — 마이너스로 떨어져도 하던 대로 일하고 팔면 다섯 주 안에 소지금이 다시 쌓이고 이자를 제때 낸다', () => {
    const D = quiet(TWO), out = [];
    for (let r = 0; r < 4; r++) {
      let s = sunday(TWO, { ...LATE, b_in: true, credits: 0, milk: 0, milk_val: 0, feed: 12, ...menu('콩 스튜'), bean: 10 }), back = 0;
      s = turn(D, s, { arm: ['sleep'] }).state; const low = s.vars.credits;
      for (let w = 1; w <= 8; w++) {
        for (let d = 0; d < 6; d++) s = turn(D, s, { arm: ['sleep'] }).state;
        for (const id of ['deliver', 'sell_milk', 'sell_honey', 'sell_liquor', 'relief', 'pay_interest', 'pay_bill', 'buy_supply', 'pay_relief']) { const q = engine.runInstant(D, s, id); if (q.done) s = q.state; }
        if (!back && s.vars.credits > 0 && s.vars.interest_paid) back = w;
        s = turn(D, s, { arm: ['sleep'] }).state;
      }
      out.push([low, back, s.vars.credits, s.vars.seize_n]);
    }
    return [out.every(([low, b, c]) => low < 0 && b >= 1 && b <= 5 && c > 0), '떨어진 데 · 돌아온 주 · 8주 뒤 소지금 · 징수 횟수 ' + J(out)];
  });
  check('원금 갚기 — 이자가 없는 4월에는 돈이 있어도 잠기고 까닭을 적는다. 첫 이자가 나오는 5월 6일부터 눌린다', () => {
    const at = (day, vars) => { const s = fresh(S, { credits: 3000, begun: true, ...vars }); s.vars.time_epoch += (day - 1) * 1440; return s; }, can = (s) => engine.runInstant(S, s, 'pay_principal').done === true, says = (s) => screen(S, s, 'shop');
    const first = arrive(S), april = at(28, { free_weeks: 1 }), may = at(35, { free_weeks: 0 });   // 인수한 날 · 4월 29일 · 5월 6일
    first.vars.credits = 3000;
    const g = [first, april, may].map((s) => [look(S, s, 'month') + '/' + look(S, s, 'dom') + look(S, s, 'weekday'), can(s), says(s).includes('5월 6일부터 갚는다'), /500cr 갚기/.test(says(s))]);
    return [J(g) === J([['4/1일', false, true, false], ['4/29일', false, true, false], ['5/6일', true, false, true]]), J(g)];
  });
  check('원금 갚기 셋 — 500 · 5,000 · 낼 돈과 사료값만 남기고 전부. 갚은 만큼 이자가 줄고, 빚보다 더 갚지는 않는다', () => {
    const pay = (id, vars) => { const s0 = sunday(S, { ...base, ...vars }), r = engine.runInstant(Q, s0, id); return r.done ? [T.start.debt - r.state.vars.debt - (T.start.debt - s0.vars.debt), s0.vars.credits - r.state.vars.credits, r.state.vars.wk_prin, look(Q, r.state, 'interest')] : null; }, rent = (d) => Math.round(RENT * d / T.start.debt);
    const rich = sunday(S, { ...base, credits: 20000 }), spare = look(Q, rich, 'spare_cash'), g = [pay('pay_principal', {}), pay('pay_big', { credits: 6000 }), pay('pay_big', { credits: 4999 }), pay('pay_all', { credits: 20000 }), pay('pay_all', { credits: 20000, debt: 700 }), pay('pay_principal', { credits: 300, debt: 200 })];
    const say = String(turn(Q, rich, { arm: ['pay_all'] }).send.promptBlock).includes(`원금 ${spare}cr을 갚았다`), app = screen(S, rich, 'shop');
    return [J(g) === J([[500, 500, 500, rent(T.start.debt - 500)], [5000, 5000, 5000, rent(T.start.debt - 5000)], null, [spare, spare, spare, rent(T.start.debt - spare)], [700, 700, 700, 0], [200, 200, 200, 0]]) && spare > 0 && spare < 20000 - RENT && say && app.includes(`${spare}cr 갚기`) && app.includes('5,000cr 갚기'), J([g, spare, say])];
  });
  check('빚은 세 자리마다 쉼표로 보인다', () => { const got = [100000, 99500, 30005, 1000, 999, 0].map((debt) => look(Q, fresh(S, { debt }), 'debt_say')); return [J(got) === J(['100,000', '99,500', '30,005', '1,000', '999', '0']), J(got)]; });
  check('v1.65까지 시작한 판 — 빚 3만이 그대로 이어지고 매주 내는 이자도 그만큼. 업적의 절반과 완납도 3만으로 센다. 옛 난이도 위험은 하드코어가 되고 숙련 등급은 그대로다', () => {
    const old = (vars) => { const s = fresh(S, { debt: 30000, ...vars }); delete s.vars.debt0; delete s.vars.a_frac; return s; }, a = turn(Q, old({})).state, half = unfeat(old({ debt: 15000 })), half1 = turn(Q, half).state, b = turn(Q0(), old({ difficulty: '위험', a_sk_milk: T.skill.at[4] * 2 })).state;
    const got = [look(Q, a, 'debt_from'), look(Q, a, 'interest'), look(Q, half1, 'interest'), b.vars.difficulty, look(S, b, 'a_lv_milk'), look(S, b, 'interest')], ach = half1.ach.got;
    return [J(got) === J([30000, RENT, RENT / 2, '하드코어', 4, RENT]) && !!ach.half_debt && !ach.debt_free && !turn(Q, unfeat(old({ debt: 15001 }))).state.ach.got.half_debt, J([got, Object.keys(ach)])];
  });
  check('시설 — 정제실 500 / 1000 / 1700, 보일러 400 / 800 · 평일엔 막힘', () => {
    const buy = (id, vars, st = sunday(S, { credits: 5000, ...vars })) => { const r = party.applyUpgrade(Q, st, id); return r.ok ? 5000 - r.changes.credits : false; };
    const g = [0, 1, 2, 3].map((n) => buy('upg_refine', { upg_refine: n })).concat([0, 1, 2].map((n) => buy('upg_boiler', { upg_boiler: n })), buy('upg_refine', {}, fresh(Q, { credits: 5000 })));
    return [J(g) === J([500, 1000, 1700, false, 400, 800, false, false]), J(g)];
  });
  check('패널 글 — 미치환 0, 단위가 붙는다 (한 명 · 두 명)', () => {
    const left = [], miss = [];
    for (const sch of [S, TWO]) for (const t of sch.party.tabs.filter((x) => x.template)) {
      const h = String(renderPanelTemplate(sch, fresh(sch, { a_did: '우유', a_got: 12, a_res: '상급' }), t.template)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      if (/[{}]|undefined|NaN/.test(h)) left.push(`${t.id}: ${h.slice(0, 120)}`);
      if (t.id === 'store' && !(h.includes('우유 0/80병 0cr') && h.includes('아즈키 — 지난 하루 우유 12병 상급'))) miss.push(h);
    }
    return [!left.length && !miss.length, [...left, ...miss].join(' / ') || '다 맞음'];
  });
}

console.log('━━ 🛒 통신판매 · 하던 판 ━━');
{
  const Q = quiet(), D = quiet(TWO), P = SC.require('party'), by = (n) => ITEMS.find((x) => x.name === n);
  const buy = (sch, st, name) => { const r = P.applyUpgrade(sch, st, by(name).way); return r.ok ? withVars(st, r.changes) : null; };
  const give = (sch, st, who, what) => { const r = engine.runInstant(sch, withVars(st, { gift_who: who, gift_what: what }), 'give'); return r.done ? r.state : null; };
  const own = (n = 3) => Object.fromEntries(ITEMS.map((x) => [x.it, n])), calm2 = { ...menu(), weather: '흐림', temp: 20 };
  check('물건 열넷 — 값대로 돈이 빠지고 정산서에 적히고, 이튿날 아침에 보관함으로 온다', () => {
    const wrong = [];
    for (const x of ITEMS) {
      const s = buy(Q, buy(Q, fresh(Q, { credits: 500, [x.it]: 1 }), x.name), x.name), n = turn(Q, s, { arm: ['sleep'] }).state, c = turn(Q, n, { arm: ['sleep'] }).state;
      const g = [s.vars.credits, s.vars.wk_gift, s.vars[x.it], s.vars[x.way], n.vars[x.it], n.vars[x.way], n.vars.parcel.trim(), c.vars.parcel, c.vars[x.it]];
      if (J(g) !== J([500 - 2 * x.cost, 2 * x.cost, 1, 2, 3, 0, x.name + ' 2개', '', 3])) wrong.push(x.name + J(g));
    }
    const full = [buy(Q, fresh(Q, { credits: 500, it_jelly: 9 }), '젤리'), buy(Q, fresh(Q, { credits: 500, it_jelly: 5, way_jelly: 4 }), '젤리'), buy(Q, fresh(Q, { credits: 5 }), '젤리')];
    return [!wrong.length && full.every((x) => x === null) && ITEMS.filter((x) => x.kind === '간식').length === 7 && ITEMS.filter((x) => x.kind === '용품').length === 7, wrong[0] || '간식 일곱 · 용품 일곱'];
  });
  check('건네기 — 표대로 기분 · 컨디션 · 포만이 오르고, 좋아하는 것이면 더 오른다. 다른 사람은 그대로', () => {
    const wrong = [], base = { ...calm2, ...own(), b_in: true, a_mood: 40, a_cond: 40, a_sat: 40, b_mood: 40, b_cond: 40, b_sat: 40 };
    for (const x of ITEMS) for (const [who, id, other] of [[DUO[0], 'a', 'b'], [DUO[1], 'b', 'a']]) {
      const v = give(D, fresh(D, base), who.name, x.name).vars, like = (p) => (x.kind === '간식' ? (p.snack === x.name ? T.shop.like.간식.mood : 0) : 0), more = (p) => (x.kind === '용품' && p.goods === x.name ? T.shop.like.용품.cond : 0);
      const want = (p, on) => (on ? [40 + (x.mood || 0) + like(p), 40 + (x.cond || 0) + more(p), 40 + (x.fill || 0)] : [40, 40, 40]), got = (k) => [v[k + '_mood'], v[k + '_cond'], v[k + '_sat']];
      if (J(got(id)) !== J(want(who, true)) || J(got(other)) !== J(want(DUO.find((p) => p !== who), !!x.all)) || v[x.it] !== 2) wrong.push(J([x.name, who.name, got(id), got(other), v[x.it]]));
    }
    const hot = give(Q, fresh(Q, { ...calm2, ...own(), a_mood: 40, temp: 30 }), '아즈키', '아이스크림').vars.a_mood, cold = give(Q, fresh(Q, { ...calm2, ...own(), a_mood: 40, temp: 0 }), '아즈키', '찐빵').vars.a_mood;
    return [!wrong.length && hot === 47 && cold === 46, wrong[0] || J([hot, cold])];
  });
  check('한도 — 간식은 하루에 하나, 용품은 한 주에 하나. 케이크는 모두의 간식 몫을 쓴다', () => {
    const s = fresh(D, { ...calm2, ...own(), b_in: true, feed: 60 }), a = give(D, s, '아즈키', '과자'), again = give(D, a, '아즈키', '젤리'), other = give(D, a, '카나타', '젤리'), cakeNo = give(D, a, '카나타', '케이크'), cake = give(D, s, '아즈키', '케이크');
    const next = turn(D, a, { arm: ['sleep'] }).state, g1 = give(D, next, '아즈키', '젤리');
    let u = give(D, s, '아즈키', '성인잡지'); const twice = give(D, u, '아즈키', '마사지 젤'), snackToo = give(D, u, '아즈키', '과자'), log = [];
    for (let i = 0; i < 7; i++) { u = turn(D, withVars(u, { owed: 0 }), { arm: ['sleep'] }).state; log.push(!!give(D, u, '아즈키', '마사지 젤')); }
    return [!again && !!other && !cakeNo && cake.vars.a_treat === 1 && cake.vars.b_treat === 1 && !give(D, cake, '카나타', '젤리') && !!g1 && !twice && !!snackToo && J(log) === J([false, false, false, false, false, false, true]), J([!again, !!other, !cakeNo, log])];
  });
  check('없는 식구 · 없는 물건은 못 건넨다 · 보조도 물건을 못 바꾼다', () => {
    const s = fresh(D, { ...calm2, ...own() }), v = turn(D, s, { changes: { it_cake: 9, way_feed: 50, a_treat: 1, a_sk_milk: 140 } }).state.vars;
    return [!give(D, s, '카나타', '젤리') && !give(D, fresh(D, calm2), '아즈키', '젤리') && v.it_cake === 3 && v.way_feed === 0 && v.a_treat === 0 && v.a_sk_milk === 0, J([v.it_cake, v.way_feed])];
  });
  check('건넨 것은 다음 입력의 [한 일]로 모델에게 간다 — 누구에게 무엇을. 숫자는 안 적는다', () => {
    const line = (st) => String(turn(D, st, {}).send.promptBlock).split('\n').find((x) => x.startsWith('[한 일]')) || '', s = fresh(D, { ...calm2, ...own(), b_in: true });
    const a = line(give(D, s, '아즈키', '푸딩')), b = line(give(D, s, '카나타', '초콜릿')), c = line(give(D, s, '아즈키', '케이크'));
    return [a.includes('매니저가 아즈키에게 푸딩을 건넸다 — 좋아하는 것이다') && b.includes('카나타에게 초콜릿을 건넸다.') && c.includes('다 같이 모여 케이크를 나눠 먹었다') && ![a, b, c].some((x) => /[{}]|\d/.test(x.replace('[한 일]', ''))), [a, b, c].map((x) => x.slice(40, 130)).join(' / ')];
  });
  check('통신판매 앱 — 건넬 사람과 물건, 사료, 물건 진열 · 홈에 온 택배와 모자란 사료', () => {
    const s = withVars(sunday(TWO), { ...calm2, credits: 900, b_in: true, it_pudding: 2, way_choco: 1, feed: 1, gift_who: '아즈키', gift_what: '푸딩', parcel: '푸딩 2개 ' }), a = screen(TWO, s, 'mail', 'gift_what'), b = screen(TWO, s, 'mail', 'gift_who'), h = screen(TWO, s), e = screen(TWO, withVars(s, { b_in: false }), 'mail', 'gift_who');
    const miss = [[a, '🎁 아즈키에게 푸딩'], [a, '기분 +7 · 포만 +5 · 좋아하는 것!'], [a, '푸딩 기분 +4 · 가진 것 2개'], [a, '🔒 케이크 가진 게 없다 · 모두 기분 +4'], [a, '내일 도착: 물건 1개'], [a, '간식 — 한 사람이 하루에 하나'], [a, '성인용품 — 한 사람이 한 주에 하나'], [a, '초콜릿 기분 +5 · 내일 1 20cr 사기'], [a, '사료'], [a, '포대 모자란다'], [b, '좋아하는 것 푸딩, 마사지 젤'], [h, '택배가 왔다 — 푸딩 2개'], [h, '오늘 먹을 사료가 모자란다'], [e, '🔒 카나타 아직 없는 식구']].filter(([t, w]) => !t.includes(w)).map((x) => x[1]);
    return [!miss.length && a.indexOf('건네기') < a.indexOf('사기') && !a.includes('올리기') && !/undefined|NaN|[{}]/.test(a + b + h + e), miss.join(' / ') || a.slice(0, 160)];
  });
  check('숙련도 앱 — 품목마다 등급과 남은 날, SSSSS · 안 깨어난 사람의 판은 감춘다', () => {
    const top = Object.fromEntries(Object.values(GOODS).map((g) => ['a_sk_' + g.v, T.skill.at[6] * 2])), raw = (st) => SC.require('render').renderPanelTemplate(TWO, st, TWO.party.tabs.find((t) => t.id === 'skill').template);
    const a = screen(TWO, fresh(TWO, { a_sk_milk: 20, a_apt: '당분' }), 'skill'), b = screen(TWO, fresh(TWO, top), 'skill');
    return [a.includes('아즈키 DFFFF') && a.includes('🥛 우유 D 다음까지 10일') && a.includes('🍶 술 F 다음까지 3일 · 소질') && b.includes('아즈키 SSSSS') && b.includes('상급 셋에 하나는 특급') && raw(fresh(TWO)).includes('sk-off') && !raw(fresh(TWO, { b_in: true })).includes('sk-off') && !/undefined|NaN|[{}]/.test(a + b), a.slice(a.indexOf('아즈키'), a.indexOf('아즈키') + 120)];
  });
  check('장터 — 고지서 내역이 보이고, 정산서는 옆 탭에 있다. 홈에는 앱으로 안 나온다', () => {
    const st = sunday(S, { credits: 900 }), a = screen(S, st, 'shop'), b = screen(S, st, 'ledger'), h = screen(S, st), miss = [...['공과금 134cr (수도 20 · 전기 42 · 연료비 72)', `${134 + RENT}cr 내기`, '출하 · 납부', '정산서'].filter((w) => !a.includes(w)), ...['장터', '출하 · 납부', '수입 − 지불 = 순수익', '이번 주', '지난주', '지불 · 공과금', '순수익 밖 · 투자'].filter((w) => !b.includes(w))];
    return [!miss.length && !a.includes('순수익') && !h.includes('정산서') && !screen(S, st, 'store').includes('순수익') && !/undefined|NaN|[{}]/.test(a + b), miss.join(' / ') || a.slice(-160)];
  });
  check('장터 — 다섯 품목이 늘 보인다. 없으면 [재고 없음], 평일이면 [일요일에 출하], 낼 것이 없으면 그렇게 적는다', () => {
    const none = { milk: 0, milk_val: 0, honey: 0, liquor: 0, water: 0, fuel: 0 }, sun = sunday(S, { ...none, honey: 5, honey_val: 85, market: '평소 값', credits: 900, order_good: '우유', order_left: 45 }), a = screen(S, sun, 'shop'), m = screen(S, fresh(S, { ...none, milk: 12, milk_val: 96 }), 'shop'), z = screen(S, withVars(sun, { owed: 0, interest_paid: true, debt: 0 }), 'shop');
    const n = (x, w) => x.split(w).length - 1;
    const g = [n(a, ' 출하 ') >= 5, n(a, '재고 없음'), n(a, '출하하기'), a.includes('이달 시세는 보통 등급 1병에 8cr') && a.includes('이달 시세는 보통 등급 1kg에 5cr'), a.includes('5병 — 이달 시세로 85cr'), n(m, '일요일에 출하'), n(m, '재고 없음'), m.includes('공과금 아직 없다') && !m.includes('공과금 냈다'), m.includes('남은 주문 없음'), z.includes('낼 돈 없음') && z.includes('빚 없음')];
    return [J(g) === J([true, 5, 1, true, true, 1, 4, true, true, true]) && !/undefined|NaN|[{}]/.test(a + m + z), J(g) + a.slice(0, 500)];
  });
  check('하던 판에 새 봇을 덮어도 이어진다 — 없어진 요리 · 옛 시세 · 옛 소질 · 값이 안 적힌 식수와 연료', () => {
    const st = fresh(TWO), gone = /^(way_|it_|wk_|lw_|acc_|due_|gift_)|_sk_|_treat$|_play$|_r3$|^(owed|egg|parcel|meal|water_val|fuel_val)$/;
    for (const k of Object.keys(st.vars)) if (gone.test(k)) delete st.vars[k];
    Object.assign(st.vars, { b_in: true, credits: 5000, water: 60, fuel: 40, feed: 20, menu_1: '진한 콩 스튜', menu_2: '사탕무 절임', menu_3: '농장 정식', ate: '기본식', market: '꿀 +4 · 술 −6', a_apt: '단백', b_apt: '당분', upg_kitchen: 3, milk: 20, milk_val: 160, order_good: '꿀', order_left: 9, order_weeks: 2 });
    let s = turn(D, st, {}).state; const first = s.vars, dishes = DISHES.map((x) => x[0]);
    const g = [first.menu_1, first.menu_3, first.market, first.a_apt, first.egg, first.a_sk_milk, first.owed, first.milk, look(D, s, 'water_worth'), look(D, s, 'fuel_worth'), look(D, s, 'wk_inv')];
    for (let i = 0; i < 14; i++) s = turn(D, withVars(s, { feed: 30 }), { arm: ['sleep'] }).state;
    const bad = TWO.vars.filter((v) => { const x = s.vars[v.id]; return v.type === 'int' && (!Number.isFinite(x) || x < v.min || x > v.max); });
    return [J(g) === J(['콩 스튜', '농장 정식', '평소 값', '단백', T.field.start.계란, 0, 0, 20, 60 * 3, 40 * 5, 0]) && dishes.includes('농장 정식') && !bad.length && s.vars.a_sk_milk > 0 && s.vars.b_in, J([g, bad.map((v) => v.id)])];
  });
}

console.log('━━ 사건 · 난이도 ━━');
{
  const by = (f) => LV.NAMES.map((d) => f((vars = {}) => fresh(S, { difficulty: d, ...vars }), d));
  check('난이도 — 이자 · 연료비 · 둘째 배양비 · 정제실 · 주문 보너스 · 마을 수입이 표대로', () => {
    const P = SC.require('party'), got = by((st) => { const s = st(), two = st({ b_in: true }), up = P.applyUpgrade(S, sunday(S, { ...s.vars, credits: 9000, time_epoch: undefined }), 'upg_refine'); return [look(S, s, 'interest'), look(S, two, 'interest'), look(S, s, 'day_heat'), look(S, s, 'grow_cost'), look(S, two, 'grow_cost'), look(S, s, 'order_bonus'), look(S, st({ upg_office: 3, fame: 400 }), 'order_bonus'), look(S, st({ town_nature: 5, town_leisure: 5, town_life: 5, town_industry: 5 }), 'town_income')]; });
    return [J(got) === J([[0, 0, 7, 1320, 2120, 150, 1460, 565], [200, 200, 12, 1650, 2650, 150, 1460, 565], [200, 200, 12, 2480, 3980, 120, 1168, 565], [120, 200, 12, 3300, 5300, 120, 1168, 452]]), J(got)];
  });
  check('난이도 — 시설과 마을 값 0.8 · 1 · 1.5 · 2배. 태블릿에 보이는 값과 빠지는 돈이 같다', () => {
    const P = SC.require('party'), wrong = [], shown = by((st, d) => { const k = LV.ALL[d].cost; return ['upg_refine', 'upg_garage', 'town_life'].map((id) => { const name = { upg_refine: '정제실', upg_garage: '차고', town_life: '생활' }[id], s = sunday(S, { difficulty: d, credits: 9000 }), want = T.priced(T.cost[name][0], k), r = P.applyUpgrade(S, s, id), paid = 9000 - r.changes.credits; if (paid !== want || !screen(S, s, id === 'town_life' ? 'town' : 'works').replace(/,/g, '').includes(String(want))) wrong.push(`${d} ${name} ${paid}/${want}`); return paid; }); });
    return [!wrong.length, wrong.join(' ') || J(shown)];
  });
  check('난이도 — 상급 · 보통 · 불량 확률, 하루 컨디션과 포만, 숙련도에 드는 날', () => {
    const got = by((st) => { const s = st({ a_cond: 50, a_mood: 65 }), n = turn(quiet(), st({ a_cond: 90, a_mood: 65, a_sat: 90, weather: '흐림', temp: 20, ...menu() }), { arm: ['sleep'] }).state.vars, days = (k) => look(S, st({ a_sk_milk: k * 2 }), 'a_skill'); return [look(S, s, 'a_hi'), look(S, s, 'a_mid'), look(S, s, 'a_bad'), 90 - n.a_cond, Math.min(100, 90 + T.fill.사료) - n.a_sat, days(69), days(70), days(140)]; });
    return [J(got) === J([[40, 50, 0, 7, 18, 'A', 'S', 'S'], [40, 50, 10, 10, 25, 'A', 'S', 'S'], [40, 50, 10, 11, 28, 'C', 'B', 'S'], [30, 52, 10, 11, 28, 'C', 'B', 'S']]), J(got)];
  });
  check('하드코어 — 생산이 1할 준다. 하나가 못 되는 몫은 다음 날로 넘어가 다섯 품목이 똑같이 깎인다', () => {
    const Q = quiet(), run = (job, difficulty) => { let s = fresh(Q, { difficulty, a_job: job, ...menu() }), n = 0, d = 0; while (d < 10) { s = turn(Q, withVars(s, { a_cond: 100, a_sat: 90, feed: 50, power: 100, owed: 0, [GOODS[job].v]: 0, a_rest: '0일' }), { arm: ['sleep'] }).state; if (s.vars.a_did === job && s.vars.a_res !== '불량') { n += s.vars.a_got; d++; } } return [n, s.vars.a_frac]; };
    const got = Object.keys(GOODS).map((j) => [run(j, '보통')[0], run(j, '하드코어')[0]]), want = Object.keys(GOODS).map((j) => [T.goods[j].q * 10, Math.floor(T.goods[j].q * 9)]);
    return [J(got) === J(want), J(got)];
  });
  check('지옥 — 시세가 일요일 아침마다 예고 없이 바뀐다. 폭은 더 크고, 다음 달 예고는 안 온다. 평화는 내리는 품목이 하나', () => {
    const Q = quiet(), seen = new Set(), wrong = []; let s = sunday(S, { difficulty: '지옥', market: '평소 값' }), was = s.vars.market;
    for (let w = 0; w < 10; w++) for (let d = 0; d < 7; d++) { s = turn(Q, withVars(s, { feed: 50, owed: 0, power: 100 }), { arm: ['sleep'] }).state; const sun = look(Q, s, 'weekday') === '일'; if (s.vars.market_next !== '—') wrong.push('예고'); if (!sun && s.vars.market !== was) wrong.push('평일에 바뀜'); if (sun) { seen.add(s.vars.market); if (!MARKETS_BY.지옥.some((m) => m.text === s.vars.market)) wrong.push(s.vars.market); } was = s.vars.market; }
    const m = MARKETS_BY.지옥.find((x) => x.up.includes('술') && x.down.includes('꿀')), h = fresh(S, { difficulty: '지옥', market: m.text }), calm = MARKETS_BY.평화[0], c = fresh(S, { difficulty: '평화', market: calm.text }), adj = (st) => Object.values(GOODS).map((g) => look(S, st, g.v + '_adj')).filter((x) => x < 0).length;
    const text = screen(S, withVars(sunday(S, { difficulty: '지옥' }), { market: m.text, order_next: '없음' }), 'market'), home = screen(S, sunday(S, { difficulty: '지옥', market: m.text }));
    return [!wrong.length && seen.size >= 6 && look(S, h, 'liquor_adj') === 9 && look(S, h, 'honey_adj') === -6 && adj(c) === 1 && adj(h) === 2 && text.includes('이번 주 시세') && text.includes('예고 없이') && !text.includes('이달') && home.includes('시세가 새로 바뀌었다'), J([wrong.slice(0, 3), seen.size, look(S, h, 'liquor_adj'), look(S, h, 'honey_adj'), adj(c), adj(h)]) + text.slice(0, 120)];
  });
  check('평화 — 5월이 지나도 이자도 연체도 없다. 장부 · 장터 · 차용증 어디에도 이자를 내라는 말이 없다', () => {
    const Q = quiet(), s = nights(Q, fresh(S, { difficulty: '평화', credits: 900 }), 6), n = turn(Q, turn(Q, s, { arm: ['sleep'] }).state, {}).state, shop = screen(S, s, 'shop'), home = screen(S, s), block = String(turn(Q, s).send.promptBlock), paper = SC.require('papers'), c = S.papers.items.find((x) => x.id === 'debt_free'), iou = String(engine.renderTemplate(c.old.text, engine.makeLookup(S, s.vars)));
    return [n.vars.late === 0 && n.vars.debt === T.start.debt && look(S, s, 'paid_label') === '이자 없는 빚' && look(S, s, 'todo_line') !== '이자와 공과금 내기' && !shop.includes('이자를 안 내고') && !shop.includes('첫 이자') && shop.includes('이자가 없으니') && !home.includes('이자') && block.includes('이자 없는 빚') && iou.endsWith('이자는 받지 않는다.') && !!paper, J([n.vars.late, n.vars.debt, look(S, s, 'todo_line'), iou]) + home.slice(0, 300)];
  });
  check('위기 — 사료 하나로 월요일 ⏩ → 화 아침에서 선다 / 사건 날 — 게이지 95면 event', () => {
    const a = turn(S, fresh(S, { feed: 1, ...menu() }), { ff: true }).state.meta.ffRan, b = turn(S, fresh(S, { re_gauge: 95 }), { ff: true }).state.meta.ffRan;
    return [J([a.stop, a.to, b.stop]) === J(['crisis', '화', 'event']), J([a, b])];
  });
  const notified = (st, word) => J(st.meta.pendingNotifies || []).includes(word);
  check('독촉장과 징수 통지 — [이벤트] · 종이 · 톡이 한 번씩. 평일 내내 되풀이되지 않는다. 이미 연체가 쌓인 옛 판에 덮어도 갑자기 안 온다', () => {
    const Q = Q0(), M = SC.require('messenger'), bank = (st) => (M.appView(Q, st).rooms.find((r) => r.name === '중앙신용청')?.msgs || []).map((m) => m.title || ''), pops = (st) => [...(st.papers.now || []), ...(st.papers.wait || [])].map((x) => x.id);
    const s0 = turn(Q, sunday(S, { credits: 300, owed: 0 })).state, a = turn(Q, s0, { arm: ['sleep'] }), b = turn(Q, a.state), c = nights(Q, withVars(b.state, { feed: 40 }), 6), sun = turn(Q, c).state, d = turn(Q, withVars(sun, { credits: 300, owed: 0 }), { arm: ['sleep'] }), e = turn(Q, d.state);
    const block = (t) => String(t.send.promptBlock), told = [a, b, d, e].map((t) => [block(t).includes('독촉장이 끼어'), block(t).includes('강제로 거둬 갔다')]), old = withVars(fresh(S), { late: 3 }); for (const k of ['arrear', 'arrear_paid', 'dun_new', 'seize_n', 'seize_old', 'seize_due', 'seize_fee']) delete old.vars[k]; const o = turn(Q, turn(Q, old).state);
    const titles = bank(e.state), g = [told.map((x) => x[0]).filter(Boolean).length, told.map((x) => x[1]).filter(Boolean).length, pops(a.state).includes('dun') || pops(b.state).includes('dun'), pops(d.state).includes('seized') || pops(e.state).includes('seized'), titles.filter((x) => x.startsWith('독촉장')).length, titles.filter((x) => x.startsWith('강제 징수')).length, block(o).includes('독촉장'), bank(o.state).some((x) => /독촉|징수/.test(x)), o.state.vars.arrear];
    return [J(g) === J([1, 1, true, true, 1, 1, false, false, 0]), J(g) + J(titles) + J(told)];
  });
  check('독촉 중 화면 — 할 일 · 장터 · 장부 · 현황에 밀린 이자와 걷힐 돈이 보인다. 안 밀렸으면 어디에도 없다', () => {
    const mon = fresh(S, { late: 1, arrear: RENT, credits: 300 }), sun = sunday(S, { late: 1, arrear: RENT, credits: 300, owed: 0 }), TAKE = (n) => n + Math.round(n * T.collect.fee), red = fresh(S, { credits: -140 }), clean = sunday(S, { credits: 900 }), take = TAKE(2 * RENT), P = (st) => String(turn(Q0(), st).send.promptBlock);
    const g = [screen(S, mon).includes(`밀린 이자 ${RENT}cr`), screen(S, sun).includes(`${take}cr`), screen(S, sun, 'shop').includes('밀린 것'), screen(S, mon, 'shop').includes(`${RENT}cr 내기`), screen(S, mon, 'store').includes('밀린 이자'), P(mon).includes(`밀린 이자 ${RENT}cr`), screen(S, red).includes('마이너스'), P(red).includes('소지금 -140cr'), /독촉|밀린 이자|마이너스|강제/.test(screen(S, clean) + screen(S, clean, 'store') + P(clean))];
    return [J(g) === J([...Array(8).fill(true), false]), J(g)];
  });
  check('완납 통지 · 쓰러짐 통지', () => {
    const c = turn(S, sunday(S, { debt: 400, credits: 600 }), { arm: ['pay_principal'] }).state, f = turn(S, fresh(S, { a_cond: 5 }), { arm: ['sleep'] }).state;
    const g = [notified(c, '완납'), notified(f, '아즈키가 지쳐 쓰러졌다')];
    return [J(g) === J([true, true]), J(g)];
  });
  // 사건마다 나올 수 있는 상태 하나 — 새 사건을 더하면 여기 한 줄. fw_2 = 월요일 밤이 지난 화요일의 날씨
  const HELL = { difficulty: '지옥' };
  const PROBE = {
    hell_spoil_milk: { ...HELL, milk: 60, milk_val: 500 }, hell_spoil_honey: { ...HELL, honey: 30, honey_val: 500 }, hell_spoil_liquor: { ...HELL, liquor: 20, liquor_val: 480 }, hell_spoil_water: { ...HELL, water: 150, water_val: 500 }, hell_spoil_fuel: { ...HELL, fuel: 90, fuel_val: 500 }, hell_pipe: HELL, hell_flu: HELL, hell_rumor: HELL,
    mice: { bean: 20, beet: 20, veg: 20 }, ducklings: { upg_ranch: 2 }, meteors: { town_leisure: 3 },
    market_day: { town_life: 1, honey: 10, honey_val: 160 }, train_guest: { town_industry: 3, feed: READY.length * 2 + 1 }, researcher: { town_industry: 5 },
    // 마을에서 온 일 (town.js)
    peddler: {}, cat: { mice_n: 1 }, bees: { town_nature: 2 }, barrel: { time_epoch: fresh(S).vars[SC.require('time').EPOCH_KEY] + 21 * 1440 }, craftsman: { feed: READY.length + T.events.craftsman.feed }, dispute: { town_life: 3 }, letters: { fame: 40 }, spy: { fame: 120 }, fishing: { town_nature: 1 }, band: { town_life: 1 }, checkup: { town_life: 3 }, lecture: { town_life: 4 }, sale: { town_life: 5 }, spark: { town_industry: 2 }, lunch: { town_industry: 3, bean: 9, beet: 9, veg: 9 }, sailors: { town_industry: 5 },
    // 식구 사이의 사건 (folk.js) — 화요일 아침에 터진다
    jealous: { fav_who: PEOPLE[1].name, fav_at: '놀이공원', ...Object.fromEntries(PEOPLE.map((p) => [`${p.id}_bond`, 3])) }, duel: {}, feud: {}, cookoff: { upg_kitchen: 1, bean: 9, beet: 9, veg: 9, egg: 9, meat: 9 }, lonely: Object.fromEntries(PEOPLE.map((p) => [`${p.id}_lone`, 8])),
    nightmare: Object.fromEntries(PEOPLE.map((p) => [`${p.id}_mood`, 25])), catalog: {}, gift: {},
  };
  /** 그 사건만 든 봇에서 월요일 밤을 넘겨 화요일 아침에 터뜨린다 */
  const only = (schema, id) => { const o = JSON.parse(J(schema)); o.rules.randomEvents.table = o.rules.randomEvents.table.filter((e) => e.id === id); return o; };
  const burst = (schema, id, more = {}) => {
    const { winter, ...vars } = { liquor: 5, liquor_val: 120, ...Object.fromEntries(PEOPLE.flatMap((p) => [[`${p.id}_int`, 40], [`${p.id}_in`, true]])), re_gauge: 99, re_gauge_folk: 99, order_good: '우유', order_left: 45, order_weeks: 2, fw_2: '맑음', ft_2: 20, ...PROBE[id], ...more };
    const bot = only(schema, id), v0 = Object.fromEntries(Object.entries(vars).filter(([k]) => k in fresh(bot).vars));
    const s0 = fresh(bot, v0); if (winter) s0.vars[SC.require('time').EPOCH_KEY] += 245 * 1440;   // 12월 3일 월요일
    // 그날 밤 누가 찾아오게 뽑히면 식구 사이의 일이 미뤄진다 — 눈을 바꿔 다시 굴린다
    let st; for (let i = 0; i < 9 && !st?.meta.eventLastFired[id]; i++) st = turn(bot, s0, { arm: ['sleep'] }).state;
    return { bot, st };
  };
  const pickN = (bot, st, n, opt = {}) => { const r = engine.pickChoice(bot, st, n - 1); if (!r.ok) return { no: r.reason }; const s = JSON.parse(J(st)); s.meta.pendingChoicePick = n - 1; return turn(bot, s, opt); };
  check('지옥 — 나쁜 일 넷은 지옥에만 나온다. 상하는 것은 제일 값나가는 품목의 3할. 명성은 7할, 방송 후원은 절반', () => {
    const { evaluate } = SC.require('expr'), hell = S.rules.randomEvents.table.filter((e) => e.id.startsWith('hell_')), open = (st) => hell.filter((e) => evaluate(e.when, engine.makeLookup(S, st.vars), null)).map((e) => e.id), stock = { milk: 40, milk_val: 320, honey: 20, honey_val: 340, day_seen: '' };
    const got = by((st) => open(st(stock)).length), ids = open(fresh(S, { difficulty: '지옥', ...stock })), spoil = hell.find((e) => e.id === 'hell_spoil_honey').effects.slice(0, 2).map((e) => evaluate(e.expr, engine.makeLookup(S, fresh(S, stock).vars), null));
    const order = by((st, d) => { const q = quiet(), s0 = sunday(S, { difficulty: d, milk: 60, milk_val: 480, order_good: '우유', order_left: 45, order_weeks: 1, fame: 0 }); return engine.runInstant(q, s0, 'deliver').state.vars.fame - s0.vars.fame; });
    const tip = by((st) => { const s = st({ cast_on: true }), lk = engine.makeLookup(S, s.vars), e = S.stream.gift.effects.find((x) => x.set === 'cast_tip'); return [3, 25, 60].map((gift) => evaluate(e.expr, (k) => (k === 'gift' ? gift : lk(k)), null)); });
    return [J(got) === J([0, 0, 0, 4]) && J(ids) === J(['hell_spoil_honey', 'hell_pipe', 'hell_flu', 'hell_rumor']) && J(spoil) === J([340 - 102, 14]) && J(order) === J([10, 10, 10, 7]) && J(tip) === J([[3, 25, 60], [3, 25, 60], [3, 25, 60], [2, 13, 30]]), J([got, ids, spoil, order, tip])];
  });
  const FACTORY = 12 + 8 + 16, FOLKS = 8;   // 공장 · 날씨 · 옛 마을 사건 열둘(첫눈과 날씨의 철은 조건 사건이라 따로 — weather.js) + 지옥의 것(상하는 품목마다 하나 · 배관 · 몸살 · 소문) + 마을에서 온 일 열여섯(town.js), 식구 사이의 일 여덟. 식구가 늘어도 줄 수는 그대로다(v1.70.0 — 사람은 터질 때 뽑는다)
  check('랜덤 사건 — 하나씩 터뜨려도 통지가 오고 값이 범위 안 (전원 · 두 명)', () => {
    const wrong = [];
    for (const schema of [S, TWO]) for (const ev of schema.rules.randomEvents.table) {
      const { bot, st } = burst(schema, ev.id);
      const said = engine.renderTemplate(ev.notify, engine.makeLookup(bot, st.vars)); if (!notified(st, said) || /[{}]|undefined|\s{2}/.test(said)) wrong.push(`${ev.id}:통지 없음`);
      const ends = [st, ...(ev.choices || []).map((_, i) => { const r = pickN(bot, st, i + 1, { arm: ['sleep'] }); if (r.no) wrong.push(`${ev.id}#${i + 1}:${r.no}`); return r.state; })].filter(Boolean);
      for (const e of ends) for (const v of bot.vars) { const x = e.vars[v.id]; if (v.type === 'int' && (!Number.isFinite(x) || x < v.min || x > v.max)) wrong.push(`${ev.id}:${v.id}=${x}`); }
    }
    const n = S.rules.randomEvents.table.length, m = TWO.rules.randomEvents.table.length;
    return [n === FACTORY + FOLKS && m === n && !wrong.length, wrong.slice(0, 6).join(' ') || `${n}종 · 둘이어도 ${m}종`];
  });
  check('마을 사건은 그 장소가 열린 뒤에만 · 합류 전인 사람의 사건은 안 나온다', () => {
    const { evaluate, truthy } = SC.require('expr'), open = (st, id) => { const e = TWO.rules.randomEvents.table.find((x) => x.id === id); return !!evaluate(e.when, engine.makeLookup(TWO, st.vars), null); };
    const rich = { honey: 10, feed: 20, b_int: 90, b_mood: 10, credits: 900 }, town = { town_leisure: 5, town_life: 5, town_industry: 5 };
    const ids = ['meteors', 'market_day', 'train_guest', 'researcher'], a = fresh(TWO, rich), b = fresh(TWO, { ...rich, ...town });
    const g = [ids.map((id) => open(a, id)), ids.map((id) => open(b, id)), ['nightmare', 'catalog', 'gift', 'lonely', 'jealous', 'duel', 'feud', 'cookoff'].map((id) => open(fresh(TWO, { ...rich, ...town, b_lone: 9, b_bond: 3, fav_who: '아즈키', upg_kitchen: 1, bean: 9, beet: 9, egg: 9, veg: 9, meat: 9 }), id)), open(fresh(TWO, { ...rich, ...town, order_good: '꿀', order_left: 5 }), 'market_day')];
    return [g[0].every((x) => !x) && g[1].every(Boolean) && g[2].every((x) => !x) && !g[3], J(g)];
  });
  check('손님 · 연구원 · 카탈로그 — 적힌 값 그대로, 돈이 모자라면 선물은 잠긴다', () => {
    const E = T.events, d = (id, n, k, more) => { const { bot, st } = burst(S, id, more), r = pickN(bot, st, n); return r.no ? r.no : k.map((x) => r.state.vars[x] - st.vars[x]); }, k = ['credits', 'a_cond', 'a_mood'], mid = { a_cond: 60, a_mood: 60 }, lone = Object.fromEntries(PEOPLE.slice(1).map((p) => [`${p.id}_int`, 0])), K = T.folk;   // 카탈로그는 첫 사람만 접게
    const g = [d('train_guest', 1, k, mid), d('train_guest', 2, k, mid), d('researcher', 1, k, mid), d('researcher', 2, k, mid), d('catalog', 1, k, { ...mid, ...lone }), d('catalog', 2, k, { ...mid, ...lone })];
    const { bot, st } = burst(S, 'catalog'); st.vars.credits = 10;
    const want = [[E.train_guest.pay, -E.train_guest.cond, 0], [0, E.train_guest.calm, 0], [E.researcher.pay, -E.researcher.cond, -E.researcher.mood], [0, 0, E.researcher.trust], [-K.catalog.cost, 0, K.catalog.mood], [0, 0, 0]];
    return [J(g) === J(want) && engine.pickChoice(bot, st, 0).ok === false, J(g)];
  });
  check('첫눈 — 그해 처음 눈 오는 날 한 번, 이튿날 또 와도 안 온다. 4월이면 다시 센다', () => {
    const Z = JSON.parse(J(S)); delete Z.rules.randomEvents;
    const snow = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].flatMap((k) => [[`fw_${k}`, '눈'], [`ft_${k}`, -2]]));
    const a = turn(Z, fresh(Z, { ...snow, snow_seen: 0 }), { arm: ['sleep'] }).state, seen = a.vars.snow_seen;
    a.vars.snow_seen = 2;   // 시작이 4월이라 밤마다 0으로 돌아간다 — 겨울 밤 규칙은 식으로 따로 본다
    const { evaluate } = SC.require('expr'), rule = S.actions.find((x) => x.id === 'sleep').effects.find((e) => e.set === 'snow_seen').expr, at = (month, snow_seen) => evaluate(rule, (k) => ({ month, snow_seen })[k], null);
    const again = turn(Z, a, {}).state, g = [notified(a, '첫눈'), seen, notified(again, '첫눈'), at(12, 1), at(12, 2), at(1, 0), at(4, 2)];
    return [J(g) === J([true, 1, false, 2, 2, 0, 0]), J(g)];
  });
  // ═══ 🏘️ 마을에서 온 일 — town.js ═══
  const V = T.events, WHOLE = Object.fromEntries(PEOPLE.slice(1).map((p) => [`${p.id}_in`, false])), mid = { a_cond: 60, a_mood: 60, credits: 900, wk_etc: 0, wk_gift: 0, fame: 0, ...WHOLE };
  /** 그 사건을 터뜨려 n번을 골랐을 때 바뀐 값만 — flip은 미리 뽑아 둔 눈 */
  const deal = (id, n, more = {}, flip) => { const { bot, st } = burst(S, id, { ...mid, ...more }); if (flip) st.vars.ev_no = flip; const r = pickN(bot, st, n); if (r.no) return r.no; return Object.fromEntries(S.vars.filter((v) => J(st.vars[v.id]) !== J(r.state.vars[v.id]) && !['time_epoch', 'town_n'].includes(v.id)).map((v) => [v.id, v.type === 'int' ? r.state.vars[v.id] - st.vars[v.id] : r.state.vars[v.id]])); };
  const same = (a, b) => J(Object.entries(a).sort()) === J(Object.entries(b).sort());
  check('마을에서 온 일 — 고르면 단추에 적힌 만큼만 바뀐다', () => {
    const P = V.peddler, bag = Object.fromEntries(P.snack.items.map((n) => [ITEMS.find((x) => x.name === n).it, 1])), food = Object.fromEntries(['bean', 'beet', 'veg', 'egg', 'meat'].map((k) => [k, P.food.each])), plots = { bean: 4, beet: 9, veg: 9 };
    const cases = [
      ['peddler', 1, {}, { credits: -P.snack.cost, wk_gift: P.snack.cost, ...bag }], ['peddler', 2, { bean: 1, beet: 1, veg: 1, egg: 1, meat: 1 }, { credits: -P.food.cost, wk_etc: -P.food.cost, ...food }], ['peddler', 3, {}, { a_mood: P.tea }],
      ['cat', 1, {}, { cat: true }], ['cat', 2, {}, { feed: -V.cat.feed, a_mood: V.cat.treat }],
      ['bees', 1, {}, { honey: V.bees.honey, honey_val: V.bees.honey * T.goods.꿀.price[1] }], ['bees', 1, { honey: 39, honey_val: 600 }, { honey: 1, honey_val: 17 }], ['bees', 2, {}, { bee_year: 2187 }],
      ['barrel', 1, {}, { liquor: V.barrel.good, liquor_val: V.barrel.good * T.goods.술.best }, 1], ['barrel', 1, {}, { a_mood: V.barrel.laugh }, 2], ['barrel', 2, {}, { credits: V.barrel.sell, wk_etc: V.barrel.sell }],
      ['craftsman', 1, {}, { feed: -V.craftsman.feed, craft_on: true }], ['craftsman', 2, {}, {}],
      ['dispute', 1, {}, { fame: V.dispute.fame, a_mood: -V.dispute.tired }], ['dispute', 2, { liquor: 5, liquor_val: 120 }, { liquor: -2, liquor_val: -48, fame: V.dispute.fame, a_mood: V.dispute.mood }], ['dispute', 3, {}, {}],
      ['spy', 1, { fame: 120, milk: 40, milk_val: 320 }, { credits: V.spy.pay, wk_etc: V.spy.pay, rumor_good: '우유', rumor_by: -V.spy.down, rumor_left: V.spy.days }], ['spy', 2, { fame: 120, milk: 40, milk_val: 320 }, { a_mood: V.spy.mood }],
      ['fishing', 1, {}, { a_mood: V.fishing.mood, a_cond: -V.fishing.cond, credits: V.fishing.prize, wk_etc: V.fishing.prize }, 1], ['fishing', 1, {}, { a_mood: V.fishing.mood, a_cond: -V.fishing.cond }, 2], ['fishing', 2, {}, { a_mood: V.fishing.watch }],
      ['lecture', 1, {}, { credits: V.lecture.pay, wk_etc: V.lecture.pay, fame: V.lecture.fame, a_cond: -V.lecture.cond }], ['lecture', 2, {}, { a_cond: V.lecture.calm }],
      ['lunch', 1, plots, { bean: -4, beet: -2, credits: V.lunch.pay, wk_etc: V.lunch.pay }], ['lunch', 2, plots, {}],
    ];
    const skip = ['bought', 'deal_n'], wrong = cases.flatMap(([id, n, more, want, flip]) => { const got = deal(id, n, { ...menu(), ...more }, flip); if (typeof got === 'string') return [`${id}#${n} ${got}`]; for (const k of skip) delete got[k]; return same(got, want) ? [] : [`${id}#${n} ${J(got)} ≠ ${J(want)}`]; });
    return [!wrong.length, wrong.slice(0, 4).join(' / ') || `${cases.length}가지`];
  });
  check('마을에서 온 일 — 고를 것 없는 것도 적힌 만큼. 돈이나 술이 모자라면 그 단추만 잠긴다', () => {
    const run = (id) => { const e = S.rules.randomEvents.table.find((x) => x.id === id), st = fresh(S, { ...mid, acc_power: 21 }), { evaluate } = SC.require('expr'), out = {}; for (const f of e.effects) { const v = evaluate(f.expr, engine.makeLookup(S, st.vars), null); if (v !== st.vars[f.set]) out[f.set] = v; } return out; };
    const g = [['letters', { a_mood: 60 + V.letters.mood }], ['band', { a_mood: 60 + V.band.mood }], ['checkup', { a_cond: 60 + V.checkup.cond }], ['sale', { sale_left: V.sale.days }], ['spark', { acc_power: 0 }], ['sailors', { rumor_good: '술', rumor_by: V.sailors.up, rumor_left: V.sailors.days }]].filter(([id, want]) => { const got = run(id); delete got.town_n; if (id === 'spark') delete got.spark_on; return !same(got, want); }).map(([id]) => id + J(run(id)));
    const poor = burst(S, 'peddler', { ...mid, credits: 5 }), dry = burst(S, 'dispute', { ...mid, liquor: 1, liquor_val: 24 }), ok = (x, i) => engine.pickChoice(x.bot, x.st, i).ok, next = (() => { const { bot, st } = burst(S, 'peddler', mid); return turn(bot, st, { arm: ['sleep'] }).state; })();
    const locks = [ok(poor, 0), ok(poor, 1), ok(poor, 2), ok(dry, 0), ok(dry, 1), ok(dry, 2), engine.pickChoice(S, next, 0).ok, engine.pickChoice(S, next, 2).ok];
    return [!g.length && J(locks) === J([false, false, true, true, false, true, false, true]), J([g, locks])];
  });
  check('마을에서 온 일 — 길이 막힌 날 · 방송 중 · 데이트 날 · 밀브룩에 나와 있을 때는 안 온다. 고양이가 있으면 쥐도 고양이도 안 온다', () => {
    const { evaluate } = SC.require('expr'), ids = require('./town').IDS, list = S.rules.randomEvents.table.filter((e) => ids.includes(e.id)), rich = { time_epoch: fresh(S).vars[SC.require('time').EPOCH_KEY] + 21 * 1440, town_nature: 5, town_leisure: 5, town_life: 5, town_industry: 5, fame: 500, mice_n: 1, feed: 30, bean: 9, beet: 9, veg: 9, milk: 60, milk_val: 500 };
    const open = (v) => { const st = fresh(S, { ...rich, ...v }); return S.rules.randomEvents.table.filter((e) => evaluate(e.when, engine.makeLookup(S, st.vars), null)).map((e) => e.id).filter((id) => ids.includes(id) || id === 'mice'); };
    const e = look(S, fresh(S, rich), 'elapsed'), shut = { snow_mon: e, snow_kind: 2, snow_told: e, weather: '눈', temp: -9 }, g = [open({}).length, open({ ...shut, time_epoch: rich.time_epoch }).length, open({ cast_on: true }).length, open({ date_day: '아즈키' }).length, open({ location: '호수 공원' }).filter((x) => x !== 'mice').length, open({ cat: true }).filter((x) => ['cat', 'mice'].includes(x)).length];
    const visitors = ['merchant', 'market_day', 'train_guest', 'researcher'], closed = visitors.filter((id) => { const x = S.rules.randomEvents.table.find((y) => y.id === id), st = fresh(S, { ...rich, ...shut, time_epoch: rich.time_epoch + 1440, liquor: 9, liquor_val: 200, honey: 9, honey_val: 150 }); return evaluate(x.when, engine.makeLookup(S, st.vars), null); });
    return [list.length === 16 && g[0] === 17 && g[1] <= 1 && g.slice(2, 4).every((n) => n <= 1) && g[4] === 0 && g[5] === 0 && !closed.length, J([g, closed])];
  });
  check('떠돌이 장인 — 그 주 일요일 시설 하나만 4분의 1 싸다(200cr까지). 밀브룩 투자는 그대로, 일요일이 지나면 떠난다', () => {
    const P = SC.require('party'), pay = (s, id) => { const r = P.applyUpgrade(S, s, id); return r.ok ? [s.vars.credits - r.changes.credits, withVars(s, r.changes)] : [r.reason, s]; }, base = { credits: 9000, craft_on: true, work_paid: 0 };
    const s = sunday(S, base), [a, s2] = pay(s, 'upg_store'), [b] = pay(s2, 'upg_field'), [c] = pay(s, 'town_nature'), [d] = pay(sunday(S, { ...base, difficulty: '지옥', upg_refine: 2 }), 'upg_refine'), [e] = pay(sunday(S, { credits: 9000 }), 'upg_store'), gone = turn(quiet(), withVars(s2, { interest_paid: true }), { arm: ['sleep'] }).state.vars;
    const wait = nights(quiet(), fresh(quiet(), { craft_on: true, work_paid: 0, feed: 90 }), 6).vars;
    return [J([a, b, c, d, e, gone.craft_on, gone.work_paid, wait.craft_on]) === J([T.cost.창고[0] - Math.round(T.cost.창고[0] * 0.25), T.cost.밭[0], T.cost.자연[0], T.cost.정제실[2] * 2 - 200, T.cost.창고[0], false, 0, true]), J([a, b, c, d, e, gone.craft_on, gone.work_paid, wait.craft_on])];
  });
  check('개점 세일 · 남는 전기 · 술값 소문 — 적힌 날만큼만 가고 저절로 끝난다', () => {
    const P = SC.require('party'), Q = quiet(), price = (s) => { const r = P.applyUpgrade(S, withVars(s, { credits: 500 }), 'way_pudding'); return 500 - r.changes.credits; }, pud = T.shop.간식.푸딩.cost;
    let s = fresh(Q, { sale_left: V.sale.days, feed: 60 }); const sale = []; for (let i = 0; i < 5; i++) { sale.push(price(s)); s = turn(Q, s, { arm: ['sleep'] }).state; }
    let p = fresh(Q, { spark_on: true, acc_power: 0, feed: 60 }); const due = []; for (let i = 0; i < 13; i++) { p = turn(Q, p, { arm: ['sleep'] }).state; if (look(Q, p, 'weekday') === '일') due.push(p.vars.due_power); }
    let r = fresh(Q, { rumor_good: '술', rumor_by: V.sailors.up, rumor_left: V.sailors.days, market: '평소 값', feed: 60 }); const adj = [], sun = []; for (let i = 0; i < 9; i++) { adj.push(look(Q, r, 'liquor_adj')); if (look(Q, r, 'weekday') === '일') sun.push(look(Q, r, 'liquor_adj')); r = turn(Q, r, { arm: ['sleep'] }).state; }
    const cut = Math.round(pud * (1 - V.sale.off)), other = look(Q, fresh(Q, { rumor_good: '술', rumor_by: 5, rumor_left: 3, market: '평소 값' }), 'milk_adj');
    return [J(sale) === J([cut, cut, cut, pud, pud]) && J(due) === J([0, 49]) && J(adj) === J([5, 5, 5, 5, 5, 5, 5, 0, 0]) && J(sun) === J([5]) && other === 0, J([sale, due, adj, sun, other])];
  });
  check('창고 고양이와 벌통 — 일요일마다 사료 하나, 이름은 고양이가 있을 때만 적힌다. 벌통은 시월까지 토요일마다 1구획에서 하나', () => {
    const Q = quiet(), sun = sunday(S, { feed: 40, interest_paid: true, upg_ranch: 1 }), eat = (v) => 40 - turn(Q, withVars(sun, v), { arm: ['sleep'] }).state.vars.feed, week = (v) => look(Q, withVars(sun, v), 'feed_week');
    const name = (v, to) => turn(Q, fresh(Q, v), { changes: { cat_name: to } }).state.vars.cat_name, line = (v) => String(engine.sendPhase(S, fresh(S, v), { rng: seededRng('t', 1, 's') }).promptBlock);
    const crop = (v) => { const s = withVars(nights(Q, fresh(Q, { ...menu(), feed: 60 }), 5), { bean: 0, beet: 0, veg: 0, ...v }), x = turn(Q, s, { arm: ['sleep'] }).state.vars; return [x.bean, x.beet, x.veg]; }, at = (month) => look(S, { vars: { ...fresh(S).vars, bee_year: 2187, time_epoch: fresh(S).vars[SC.require('time').EPOCH_KEY] + (month - 4) * 30.5 * 1440 | 0 } }, 'bee_on');
    const g = [eat({ cat: true }) - eat({}), week({ cat: true }) - week({}), name({ cat: true }, '두부'), name({}, '두부'), line({ cat: true, cat_name: '두부' }).includes('고양이가 산다(이름 두부)'), /고양이/.test(line({})), crop({}), crop({ bee_year: 2187 }), crop({ bee_year: 2187, plot_1: '비움' }), crop({ bee_year: 2187, plot_1: '채소' }), !!at(10), !!at(11), !!look(S, fresh(S), 'bee_on')];
    return [J(g) === J([1, 2, '두부', '', true, false, [4, 2, 0], [5, 2, 0], [2, 2, 0], [2, 2, 3], true, false, false]), J(g)];
  });
  check('사건 글에 숫자가 없다 — 단추의 값만', () => {
    const t = [...S.rules.randomEvents.table, ...S.rules.events.filter((e) => e.id === 'first_snow' || e.id.startsWith('wx_'))], hit = t.flatMap((e) => [e.notify, e.omen, ...(e.choices || []).map((c) => c.inject)]).filter((x) => /\d/.test(String(x || '').replace('섹터 7', '').replace(/\{[^{}]*\}/g, '')));   // {…} 안은 식이다 — 거기 든 글은 아래 식구 사이의 사건 절이 본다
    return [!hit.length, hit[0] || `${t.length}종`];
  });
}

console.log('━━ 📅 한 해 — 축제 · 휴일 · 생일 ━━');
{
  const { YEAR } = require('./days'), Y = T.year, C = SC.require('calendar'), TIME = SC.require('time'), cfg = TIME.timeConfig(S), Q = Q0();
  const epoch = (y, m, d, h = 7) => TIME.epochFrom({ y, m, d, h, mi: 0 }), dayNo = (y, m, d) => Math.floor(epoch(y, m, d) / 1440), dateOf = (n) => TIME.calendarOf(n * 1440);
  /** 그날 아침의 상태 — 날씨는 순하게 */
  const on = (schema, y, m, d, vars = {}) => fresh(schema, { ...MILD, weather: '흐림', temp: 20, free_weeks: 0, order_good: '우유', order_left: 45, order_weeks: 2, time_epoch: epoch(y, m, d), ...vars });
  /** 전날 밤을 닫고 그날 아침을 맞는다 */
  const wake = (schema, y, m, d, vars = {}) => { const p = dateOf(dayNo(y, m, d) - 1); return turn(schema, on(schema, p.y, p.m, p.d, vars), { arm: ['sleep'] }).state; };
  const pickN = (bot, st, n, opt = {}) => { const r = engine.pickChoice(bot, st, n - 1); if (!r.ok) return { no: r.reason }; const x = JSON.parse(J(st)); x.meta.pendingChoicePick = n - 1; return turn(bot, x, opt); };
  const said = (st, w) => J(st.meta.pendingNotifies || []).includes(w), first = (id, y0 = 2187) => C.daysIn(cfg, [S.calendar.marks.find((k) => k.id === id)], {}, dayNo(y0, 4, 1), dayNo(y0 + 1, 3, 31))[0];
  const startOf = (id) => { const c = dateOf(first(id).start); return [c.y, c.m, c.d]; };

  check('휴일은 어느 해에나 스무 날, 축제 여덟 · 작은 날 여섯. 같은 날에 둘이 안 겹치고 일요일에 안 걸린다', () => {
    const marks = S.calendar.marks.filter((k) => YEAR.some((d) => d.id === k.id)), out = [];
    for (let y = 2187; y < 2199; y++) {
      const evs = C.daysIn(cfg, marks, {}, dayNo(y, 4, 1), dayNo(y + 1, 3, 31)), days = evs.flatMap((e) => e.days.map((d) => [d, e.mk.kind])), of = (k) => days.filter((x) => x[1] === k);
      if (of('holiday').length !== 20 || of('festival').length !== 8 || of('small').length !== 5 || new Set(days.map((x) => x[0])).size !== days.length || [...of('holiday'), ...of('festival')].some((x) => cfg.weekdays[dateOf(x[0]).wd] === '일')) out.push([y, of('holiday').length, of('festival').length, of('small').length, days.length - new Set(days.map((x) => x[0])).size]);
    }
    return [!out.length, J(out)];
  });
  check('휴일 — 다 같이 쉬고 수당이 나온다. 특근을 걸면 일하지만 기분이 상하고, 그날 밤 풀린다', () => {
    const a = turn(Q, on(Q, 2187, 4, 12, { a_cond: 50, a_mood: 50, trip: EMPTY }), { arm: ['sleep'] }).state.vars, st = on(Q, 2187, 4, 12, { a_cond: 50, a_mood: 50, trip: EMPTY }), b = turn(Q, st, { arm: ['over_set', 'sleep'] }).state.vars;
    const g = [a.a_did, a.a_got, a.credits - 600, a.a_cond - 50, b.a_did, b.credits - 600, b.over, look(Q, st, 'a_now')];
    return [J(g) === J(['휴일', 0, Y.holiday.pay[0], Y.holiday.cond + T.bed[0], '우유', 0, false, '휴일 · 다 같이 쉼']) && a.a_mood > b.a_mood + 8, J([...g, a.a_mood, b.a_mood])];
  });
  check('축제 여덟 — 아침에 한 번 묻는다. 가면 그날 생산이 없고, 안 가면 평소대로. 고른 뒤에는 다시 안 묻는다', () => {
    const wrong = [], shown = [];
    for (const d of YEAR.filter((x) => x.kind === 'festival')) {
      const st = wake(Q, ...startOf(d.id), { a_cond: 50, a_mood: 50, credits: 900, milk: 20, milk_val: 200, town_life: 1 }), ev = Q.rules.events.find((e) => e.id === `fest_${d.id}`);
      if (st.meta.pendingChoice?.id !== ev.id || !said(st, d.label)) { wrong.push(d.id + ' 안 물음'); continue; }
      const go = pickN(Q, st, 1), again = go.state.meta.pendingChoice, night = turn(Q, go.state, { arm: ['sleep'] }).state.vars, stay = pickN(Q, st, ev.choices.length, { arm: ['sleep'] }).state.vars;
      if (again) wrong.push(d.id + ' 또 물음');
      if (!night[`saw_${d.id}`] || stay[`saw_${d.id}`]) wrong.push(d.id + ' 가 본 축제가 안 적힘');   // 업적 「축제 개근」
      if (night.a_did !== '축제' || night.a_got !== 0 || night.fest || stay.a_did === '축제') wrong.push(`${d.id} ${night.a_did} ${night.a_got} ${stay.a_did}`);
      shown.push(`${d.label} 컨디션 +${night.a_cond - st.vars.a_cond}`);
    }
    return [!wrong.length, wrong.join(' ') || shown.join(' · ')];
  });
  check('축제마다의 것 — 두 배 수확 · 꽃 · 두 배 마을 수입 · 품평회 등수와 상금 · 명성', () => {
    const at = (id, n, v = {}) => { const st = wake(Q, ...startOf(id), { credits: 900, town_life: 1, plot_1: '콩', plot_2: '콩', plot_3: '콩', bean: 0, ...v }), go = pickN(Q, st, n).state; return { st, go, night: turn(Q, go, { arm: ['sleep'] }).state }; };
    const seed = at('seed', 1), seed0 = at('seed', 2), fl = at('flower', 2), town = at('found', 1), town0 = at('found', 2), wine = at('wine', 1);
    const fair = (v) => { const x = at('fair', 1, v); return [x.go.vars.fair_item, x.go.vars.fair_place, x.go.vars.credits - x.st.vars.credits]; };
    const g = [seed.night.vars.bean, seed0.night.vars.bean, fl.go.vars.a_int - fl.st.vars.a_int, fl.go.vars.credits - fl.st.vars.credits, (town.night.vars.credits - town.go.vars.credits) - (town0.night.vars.credits - town0.go.vars.credits), wine.go.vars.fame - wine.st.vars.fame,
      ...[{ milk: 10, milk_val: 115 }, { milk: 10, milk_val: 60, honey: 8, honey_val: 170 }, {}].map((v) => fair({ a_job: '농장', ...v }))];
    return [J(g) === J([12, 6, Y.flower.int, -Y.flower.cost, T.town.생활[1], Y.wine, ['우유', 1, Y.fair.prize[0]], ['꿀', 2, Y.fair.prize[1]], ['없음', 4, 0]]), J(g)];
  });
  check('대목 — 달력에는 축제 앞 일요일 하루만. 시세는 안 건드리고, 그날이 마감인 납품 주문이 두세 주 전에 그 품목으로 온다(보너스 두 배)', () => {
    const lead = (m, d) => look(S, on(S, 2187, m, d), 'lead_id'), adj = Object.values(GOODS).map((x) => look(S, on(S, 2187, 5, 13, { market: '평소 값' }), `${x.v}_adj`)), B = T.fame.bonus[0];
    // 토요일에 마감이 닥친 주문 → 일요일 아침의 예고 → 월요일의 새 주문
    const roll = (m, d) => { const sat = on(Q, 2187, m, d, { order_weeks: 1, market: '평소 값' }), sun = engine.outputPhase(Q, turn(Q, sat, { arm: ['sleep'] }).state, {}, {}, { rng: seededRng('f', m, d) }).state, mon = turn(Q, sun, { arm: ['sleep'] }).state; return { sun, mon, say: [mon.vars.order_feast, mon.vars.order_weeks, look(Q, mon, 'order_bonus') / B, sun.vars.feast_next] }; };
    const two = roll(4, 28), three = roll(4, 21), far = roll(4, 14), eve = roll(5, 12), all = roll(8, 25);
    const g = [[lead(5, 6), lead(5, 12), lead(5, 13), lead(5, 14), lead(5, 19), lead(9, 9), lead(12, 23)], adj, two.say, three.say, far.say, eve.say, all.say, [two.mon.vars.order_good, three.mon.vars.order_good, two.mon.vars.order_left], look(Q, two.sun, 'news').split(' / ').at(-1), look(Q, two.mon, 'order_label')];
    const want = [['', '', 'flower', '', '', 'harvest', 'xmas'], [0, 0, 0, 0, 0], ['flower', 2, 2, 'flower'], ['flower', 3, 2, 'flower'], ['', 2, 1, ''], ['', 2, 1, ''], ['harvest', 2, 2, 'harvest'], ['꿀', '꿀', T.goods.꿀.order], '내일부터 꽃시장 대목 주문 — 꿀 22병, 2주 안, 보너스 두 배', '꽃시장 대목 · 섹터 7 협동조합 — 꿀 22병 남음, 다음 주 일요일까지 (다 채우면 +300cr)'];
    return [J(g) === J(want), J(g.map((x, k) => (J(x) === J(want[k]) ? '·' : x)))];
  });
  check('대목 주문 — 시세가 내려도 평소 값, 오르면 오른 값. 그냥 출하해도 주문 몫만 그렇다. 보통 주문은 시세 그대로', () => {
    const MK = (k) => MARKETS.find((m) => m[k].includes('꿀')).text, sw = T.goods.꿀.swing, B = T.fame.bonus[0], w = (more) => on(Q, 2187, 5, 6, { credits: 0, honey: 30, honey_val: 510, order_good: '꿀', order_left: 22, order_weeks: 2, order_feast: 'flower', ...more });
    const got = (st, act) => engine.runInstant(Q, st, act).state.vars.credits, part = 510 * 22 / 30;
    const g = [got(w({ market: MK('down') }), 'deliver'), got(w({ market: MK('up') }), 'deliver'), got(w({ market: MK('down'), order_feast: '' }), 'deliver'), got(w({ market: MK('down') }), 'sell_honey'), got(w({ market: MK('down'), order_left: 0 }), 'sell_honey')];
    return [J(g) === J([part + B * 2, part + 22 * sw + B * 2, part - 22 * sw + B, 510 - 8 * sw + B * 2, 510 - 30 * sw]), J([g, part])];
  });
  check('대목 주문의 톡과 송장 — 새 주문 알림이 한 번만 오고 무엇에 쓸 것인지 적는다. 송장에는 띠가 붙는다', () => {
    const M = SC.require('messenger'), at = (m, d, more = {}) => turn(Q, on(Q, 2187, m, d, { order_weeks: 1, b_in: true, ...more })).state, got = (s) => M.appView(Q, s).rooms.flatMap((r) => r.msgs.filter((x) => /주문$/.test(x.title || '')).map((x) => [r.name, x.title, x.body]));
    const s = nights(Q, at(4, 21), 9), l = got(s).filter((x) => x[1] === '대목 주문'), wine = nights(Q, at(11, 3, { order_good: '우유' }), 3), k = got(wine).filter((x) => x[1] === '대목 술 주문');
    const paid = engine.runInstant(Q, on(Q, 2187, 5, 13, { honey: 22, honey_val: 374, order_good: '꿀', order_left: 22, order_weeks: 1, order_feast: 'flower', order_next: '우유' }), 'deliver').state, bill = paid.papers.wait.find((x) => x.look === 'box');
    return [l.length === 1 && l[0][2].includes('꿀 22병') && l[0][2].includes('내일부터 3주 안에') && l[0][2].includes('꽃시장에 쓸 몫이라 웃돈이 두 배입니다') && l[0][2].includes('300cr') && k.length === 1 && k[0][0] === '브램 머서' && k[0][2].includes('햇술 여는 날에 풀 술이다') && J(bill || {}).includes('꽃시장 대목 ▸ 보너스 두 배') && J(bill || {}).includes('대목 보너스'), J([l, k, bill && [bill.badge, bill.rows]])];
  });
  check('빨리 가기 — 작은 휴일은 지나가고, 축제와 큰 명절 아침에는 선다', () => {
    const run = (m, d) => { const r = engine.armFastForward(Q, on(Q, 2187, m, d, { feed: 60, a_cond: 90, a_mood: 90 }), true); if (!r.armed) return r.blocked; const s = turn(Q, r.state).state, c = dateOf(Math.floor(s.vars.time_epoch / 1440)); return `${c.m}/${c.d} ${s.meta.ffRan?.stop}`; };
    const g = [run(4, 9), run(4, 16), run(9, 10), run(8, 13)];
    const r = J(engine.sendPhase(Q, engine.armFastForward(Q, on(Q, 2187, 4, 9, { feed: 60, a_cond: 90, a_mood: 90 }), true).state, { rng: seededRng('ff') })), told = r.includes('[목 · 항해자의 날] 아즈키 휴식') && !r.includes('[목] ');
    return [J(g) === J(['4/15 settle', '4/21 event', '9/13 event', '8/19 settle']) && told, J([g, told])];   // 보고 줄도 그날을 쉰 날로 적는다
  });
  check('태어난 날 — 첫 사람은 인수하는 날, 배양한 사람은 깨어난 아침이 저절로 적힌다. 100일과 해마다의 생일이 온다', () => {
    const Z = JSON.parse(J(TWO)); delete Z.rules.randomEvents;
    const s0 = turn(Z, arrive(Z)).state, g = turn(Z, on(Z, 2187, 5, 12, { grow_who: PEOPLE[1].name, grow_left: 1, grow_mix: '당분', order_good: '우유' }), { arm: ['sleep'] }).state;
    const evs = C.daysIn(cfg, Z.calendar.marks.filter((k) => /^(birth|d100)_b$/.test(k.id)), g.vars, dayNo(2187, 4, 1), dayNo(2189, 6, 1)).map((e) => { const c = dateOf(e.start); return `${c.y}-${c.m}-${c.d}${e.first ? ' 탄생' : e.n ? ' 생일' : ' 100일'}`; });
    const was = on(Z, 2187, 6, 5, { b_in: true }); was.meta.firedOnce = { ...was.meta.firedOnce, b_wake: true }; const old = turn(Z, was).state.vars;   // 하던 판 — 첫 사람만 저절로, 나머지는 유저가 고른다
    return [old.a_birth === '2187-04-01' && old.b_birth === '' && C.picksFor(Z, { vars: old }, { year: 2187, month: 5, dom: 1 }).length === 2 && s0.vars[`${PEOPLE[0].id}_birth`] === '2187-4-1' && g.vars.b_in && g.vars.b_birth === '2187-5-13' && J(evs) === J(['2187-5-13 탄생', '2187-8-21 100일', '2188-5-13 생일', '2189-5-13 생일']), J([s0.vars.a_birth, g.vars.b_birth, evs, old.a_birth, old.b_birth, C.picksFor(Z, { vars: old }, { year: 2187, month: 5, dom: 1 })])];
  });
  check('생일에 건네면 두 배 · 성탄절은 누구에게나 · 가면의 밤은 간식만 · 밸런타인은 초콜릿만', () => {
    const give = (y, m, d, what, v = {}) => { const st = on(TWO, y, m, d, { gift_who: PEOPLE[0].name, gift_what: what, [ITEMS.find((x) => x.name === what).it]: 1, a_mood: 40, a_cond: 40, ...v }), r = turn(TWO, st, { arm: ['give'] }).state.vars; return [r.a_mood - 40, r.a_cond - 40, r.a_choco]; };
    const plain = give(2187, 7, 3, '젤리'), birth = give(2187, 7, 3, '젤리', { a_birth: '2187-3-25' }), bd2 = give(2188, 7, 3, '젤리', { a_birth: '2187-7-3' }), x = give(2187, 12, 24, '젤리'), mask = give(2187, 10, 31, '젤리'), mask2 = give(2187, 10, 31, '거품 입욕제'), bath = give(2187, 7, 3, '거품 입욕제'), ch = give(2188, 2, 14, '초콜릿'), ch0 = give(2188, 2, 13, '초콜릿'), je = give(2188, 2, 14, '젤리');
    const two = (a, b) => a[0] === b[0] * 2 && a[1] === b[1] * 2;
    return [two(birth, plain) && two(bd2, plain) && two(x, plain) && two(mask, plain) && J(mask2) === J(bath) && ch[0] === ch0[0] * 2 && ch[2] === true && !ch0[2] && J(je) === J(plain), J([plain, birth, bd2, x, mask, mask2, bath, ch, ch0, je])];
  });
  // ═══ 🎂 생일과 100일의 저녁 — birth.js ═══
  const old2 = (st) => { st.meta.firedOnce = { ...st.meta.firedOnce, b_wake: true }; return st; };   // 카나타는 벌써 깨어나 있던 식구
  const BP = Y.party, today = (st) => Math.floor(st.vars.time_epoch / 1440), hundred = (v = {}) => turn(TWO, old2(on(TWO, 2187, 7, 9, { a_mood: 50, b_in: true, b_mood: 50, b_int: 30, b_birth: '2187-4-1', a_birth: '2186-1-1', ...v })), { arm: ['sleep'] }).state, step = (st, opt) => turn(TWO, st, opt), sees = (st) => engine.pendingChoiceEvent(TWO, st)?.id || '';
  check('생일의 저녁 — 아침에 알리고, 하루 마감을 누르면 그날 저녁 7시 휴게실로 가서 파티부터. 케이크를 켜면 주인공이 더 받고 사진이 나온다. 다시 누르면 잔다', () => {
    const m = hundred({ it_bcake: 1 }), a = step(m, { arm: ['sleep'] }), n1 = `${PEOPLE[1].name}`, c = pickN(TWO, a.state, 1), v = c.state.vars, z = step(c.state, { arm: ['sleep'] }).state, photo = (c.state.papers.now || []).find((x) => x.id === 'party_photo');
    const g = [said(m, '식구가 된 지 100일이다 — 저녁에 휴게실'), today(a.state) === today(m), when(TWO, a.state).slice(1), a.state.vars.location, sees(a.state), a.send.promptBlock.includes('[아직 잠들지 않았다]') && a.send.promptBlock.includes(n1), v.it_bcake, v.b_mood - a.state.vars.b_mood, v.b_int - a.state.vars.b_int, v.a_mood - a.state.vars.a_mood, v.cakes, photo?.title, c.send.promptBlock.includes(`주인공(${n1})`) && c.send.promptBlock.includes('[파티 중]'), today(z) - today(m), z.vars.party_on, sees(z), sees(step(z, {}).state)];
    return [J(g) === J([true, true, '19:00', '휴게실', 'party', true, 0, BP.cake.star.mood + BP.cake.all, BP.cake.star.int, BP.cake.all, 1, iga2(n1) + ' 식구가 된 지 100일', true, 1, '', '', '']), J(g)];
  });
  check('생일의 저녁 — 케이크가 없으면 그 줄이 잠기고 저녁상은 돈이 든다. 안 고르면 말로만. 고르기 전에 날이 바뀌면 딴 날에는 아무에게도 안 간다', () => {
    const m = step(hundred(), { arm: ['sleep'] }).state, no = pickN(TWO, m, 1).no, t = pickN(TWO, m, 2).state.vars; let w = m; for (let i = 0; i < 3; i++) w = step(w, {}).state;
    const late = step(m, { arm: ['sleep'] }).state; let x = late; for (let i = 0; i < 3; i++) x = step(x, {}).state;
    const g = [!!no, m.vars.credits - t.credits, t.wk_gift - m.vars.wk_gift, t.b_mood - m.vars.b_mood, t.b_int - m.vars.b_int, w.vars.b_mood - m.vars.b_mood, w.vars.b_int - m.vars.b_int, today(late) - today(m), x.vars.a_mood - late.vars.a_mood, x.vars.location === late.vars.location];
    return [J(g) === J([true, BP.table.cost, BP.table.cost, BP.table.star.mood + BP.table.all, BP.table.star.int, BP.word, 0, 1, 0, true]), J(g)];
  });
  check('생일의 저녁 — 고르지 않고 자 버리면 그날 밤 말로만 축하한 것이 된다. 이튿날 이름 빠진 글이 안 오고, 남은 카드는 지나갔다고 말한다', () => {
    const m = step(hundred({ it_bcake: 1 }), { arm: ['sleep'] }).state, late = step(m, { arm: ['sleep'] }), base = step(withVars(m, { party_on: '' }), { arm: ['sleep'] }).state.vars, card = engine.pendingChoiceEvent(TWO, late.state), open = card.choices.map((c, i) => engine.pickChoice(TWO, late.state, i).ok); let x = late, said3 = ''; for (let i = 0; i < 4; i++) { x = step(x.state, {}); said3 += x.send.promptBlock; }
    const word = pickN(TWO, m, 3), slept = step(word.state, { arm: ['sleep'] }).state.vars, base2 = step(withVars(word.state, { party_on: '' }), { arm: ['sleep'] }).state.vars, day = turn(TWO, m, { dayPassed: true }).state.vars, dayBase = turn(TWO, withVars(m, { party_on: '' }), { dayPassed: true }).state.vars;
    const g = [late.state.vars.a_mood - base.a_mood, late.state.vars.b_mood - base.b_mood, J(open), card.choices[2].label.includes('지나갔다'), said3.includes('[생일 파티]'), said3.includes('— 이다'), said3.includes('말로만 축하하고 지나갔다'), sees(x.state), slept.a_mood - base2.a_mood, word.send.promptBlock.includes(`축하했다 — ${iga2(PEOPLE[1].name)} 식구가 된 지 100일이다.`), day.a_mood - dayBase.a_mood];
    return [J(g) === J([BP.word, BP.word, '[false,false,true]', true, false, false, true, '', 0, true, BP.word]), J(g)];
  });
  check('생일의 저녁 — 저녁이 되면 저절로도 열린다. 밀브룩에 나가 있으면 기다리고, 둘이 같은 날이면 둘 다 주인공. 빨리 가기는 그날 못 건너뛴다', () => {
    const eve = (v) => step(old2(on(TWO, 2187, 7, 10, { b_in: true, b_birth: '2187-4-1', a_birth: '2186-1-1', dawn_day: '2187-7-10', time_epoch: epoch(2187, 7, 10, 18), location: '부엌', ...v })), {}).state;
    const both = pickN(TWO, eve({ a_birth: '2187-4-1', it_bcake: 1, a_int: 10, b_int: 10 }), 1).state.vars, m = hundred(), ff = engine.armFastForward(TWO, m, true), run = engine.sendPhase(TWO, engine.armFastForward(TWO, old2(on(TWO, 2187, 7, 9, { b_in: true, feed: 90, b_birth: '2187-4-1', a_birth: '2186-1-1', a_cond: 90, b_cond: 90 })), true).state, { rng: seededRng('ff', 7) }).state;
    const g = [sees(eve({})), sees(eve({ location: '마을 중심가' })), sees(eve({ time_epoch: epoch(2187, 7, 10, 15) })), both.party_on, both.a_int, both.b_int, ff.armed, String(ff.blocked).includes('생일 파티'), today(run) - dayNo(2187, 7, 9)];
    return [J(g) === J(['party', '', '', `${PEOPLE[0].name} · ${PEOPLE[1].name}`, 10 + BP.cake.star.int, 10 + BP.cake.star.int, false, true, 1]), J(g)];
  });
  check('내 생일 — 아침엔 다들 모르는 척, 저녁에 휴게실 문 앞. 어느 쪽을 골라도 파티가 열리고 그해 한 번이다', () => {
    const m = wake(Q, 2187, 8, 9, { my_birth: '08-09', a_mood: 40, a_birth: '2186-1-1' }), a = turn(Q, m, { arm: ['sleep'] }), one = pickN(Q, a.state, 1), two = pickN(Q, a.state, 2), z = turn(Q, one.state, { arm: ['sleep'] }).state, none = wake(Q, 2187, 8, 9, { a_mood: 40, a_birth: '2186-1-1' });
    const g = [said(m, '모르는 척한다'), said(m, '케이크'), a.send.promptBlock.includes('그 문 앞에 서는 데까지만'), a.state.vars.location, engine.pendingChoiceEvent(Q, a.state)?.id, ...[one, two].flatMap((r) => [r.state.vars.a_mood - a.state.vars.a_mood, r.state.vars.it_cake, r.state.vars.location, (r.state.papers.now || []).some((x) => x.id === 'party_photo' && x.title === '매니저의 생일'), r.send.promptBlock.includes(`[손편지] 이번 글에 손편지를 넣는다 — 쓰는 사람: ${PEOPLE[0].name}.`)]), today(z) - today(m), said(none, '생일')];
    return [J(g) === J([true, false, true, '숙소', 'my_day', Y.mine, 1, '휴게실', true, true, Y.mine, 1, '휴게실', true, true, 1, false]), J(g)];
  });
  check('내 생일 — 문 앞에서 고르지 않고 또 하루 마감을 누르면 식구들이 끌고 들어간다. 그날 저녁에 사진과 손편지까지 다 있고, 두 번 열리지 않는다. 다시 누르면 잔다', () => {
    const m = wake(Q, 2187, 8, 9, { my_birth: '08-09', a_mood: 40, a_birth: '2186-1-1' }), a = turn(Q, m, { arm: ['sleep'] }), b = turn(Q, a.state, { arm: ['sleep'] }), v = b.state.vars, p = b.send.promptBlock, c = turn(Q, b.state, {}), d = turn(Q, c.state, {}), z = turn(Q, b.state, { arm: ['sleep'] }), rest = [turn(Q, z.state, {})]; rest.push(turn(Q, rest[0].state, {})); const later3 = [c, d].map((t) => t.send.promptBlock).join(), next = [z, ...rest].map((t) => t.send.promptBlock).join();
    const day = turn(Q, a.state, { dayPassed: true }).state.vars, dayBase = turn(Q, withVars(a.state, { party_on: '' }), { dayPassed: true }).state.vars;
    const g = [today(b.state) - today(m), v.location, v.a_mood - a.state.vars.a_mood, v.it_cake, (b.state.papers.now || []).some((x) => x.id === 'party_photo' && x.title === '매니저의 생일'), p.includes('[손편지] 이번 글에'), p.includes('끌고 들어간다'), p.includes('[하루 마감]'), d.state.vars.a_mood - v.a_mood, d.state.vars.it_cake, later3.includes('[생일 파티]'), engine.pendingChoiceEvent(Q, d.state)?.id || '', today(z.state) - today(m), next.includes('[생일 파티]'), day.a_mood - dayBase.a_mood, day.it_cake];
    return [J(g) === J([0, '휴게실', Y.mine, 1, true, true, true, false, 0, 1, false, '', 1, false, Y.mine, 1]), J(g)];
  });
  check('생일의 저녁 — 안 골라 저절로 흘러간 파티는 그 글이 나온 뒤에 잔다. 바로 하루 마감을 눌러도 파티의 답이 먼저다', () => {
    const flow = (bot, st, n) => { let s = st; for (let i = 0; i < n; i++) s = turn(bot, s, {}).state; const a = turn(bot, s, { arm: ['sleep'] }), b = turn(bot, a.state, { arm: ['sleep'] }); return [a.send.promptBlock.includes('[생일 파티]'), a.send.promptBlock.includes('[하루 마감]'), a.send.promptBlock.includes('[손편지]'), today(a.state) - today(st), b.send.promptBlock.includes('[하루 마감]'), today(b.state) - today(st)]; };
    const crew = step(hundred(), { arm: ['sleep'] }).state, mine = turn(Q, wake(Q, 2187, 8, 9, { my_birth: '08-09', a_birth: '2186-1-1' }), { arm: ['sleep'] }).state, g = [flow(TWO, crew, 3), flow(Q, mine, 2)], ate = step(pickN(TWO, crew, 2).state, { arm: ['sleep'] });
    return [J(g) === J([[true, false, false, 0, true, 1], [true, false, true, 0, true, 1]]) && today(ate.state) - today(crew) === 1, J(g)];
  });
  check('손편지 — 내 생일에만, 식구마다 한 통씩 쓰게 하고 편지함에 남는다. 식구 파티에는 없다', () => {
    const ask = turn(TWO, old2(on(TWO, 2187, 8, 9, { my_birth: '08-09', a_birth: '2186-1-1', b_in: true, b_birth: '2186-1-2', dawn_day: '2187-8-9', party_call: true, time_epoch: epoch(2187, 8, 9, 19) })), {}).state, s = JSON.parse(J(ask)); s.meta.pendingChoicePick = 0;
    const send = engine.sendPhase(TWO, s, { rng: seededRng('mail', 1) }), st = engine.outputPhase(TWO, send.state, {}, {}, { rng: seededRng('mail', 2), pinText: `<letter from="${PEOPLE[0].name}">가</letter>\n<letter from="${PEOPLE[1].key}">나</letter>` }).state, crew = step(hundred({ it_bcake: 1 }), { arm: ['sleep'] }).state, c = pickN(TWO, crew, 1);
    const g = [send.promptBlock.includes(`쓰는 사람: ${PEOPLE[0].name} · ${PEOPLE[1].name}`), send.promptBlock.includes('세 문장에서 다섯 문장'), J(st.papers.box.map((x) => [x.w, x.d, x.y])), screen(TWO, st, null).includes('편지함'), c.send.promptBlock.includes('[손편지]')];
    return [J(g) === J([true, true, J(PEOPLE.slice(0, 2).map((p) => [p.name, '2187년 8월 9일', '매니저의 생일'])), true, false]), J(g)];
  });
  check('생일 케이크 — 이레 앞부터 하루 전까지만 판다. 이튿날 아침에 오고, 건네는 물건에는 없다. 화면이 까닭과 남은 날을 말한다', () => {
    const P2 = SC.require('party'), at = (m, d, v = {}) => old2(on(TWO, 2187, m, d, { b_in: true, credits: 500, b_birth: '2187-4-1', a_birth: '2186-1-1', ...v })), can = (st) => P2.applyUpgrade(TWO, st, 'way_bcake').ok, C1 = T.shop.cake;
    const s = at(7, 9), r = P2.applyUpgrade(TWO, s, 'way_bcake'), got = step(withVars(s, r.changes), { arm: ['sleep'] }).state, scr = screen(TWO, s, 'mail'), far = screen(TWO, at(6, 20), 'mail');
    const g = [can(at(7, 2)), can(at(7, 3)), can(s), can(at(7, 10)), can(at(7, 5, { it_bcake: C1.keep })), 500 - r.changes.credits, got.vars.it_bcake, got.vars.parcel.trim(), scr.includes(`곧 축하할 식구: ${PEOPLE[1].name}`), far.includes('앞둔 이레 동안만 판다'), screen(TWO, s).includes('오늘 시키면 생일 케이크가'), screen(TWO, got).includes('저녁에 휴게실에서 모인다. 생일 케이크도 있다'), ITEMS.some((x) => x.name === C1.name)];
    return [J(g) === J([false, true, true, false, false, C1.cost, 1, C1.name + ' 1개', true, true, true, true, false]), J(g)];
  });
  check('글 — 생일 글에 나이나 아이 이야기가 없다', () => {
    const t = J([S.rules.events.filter((e) => ['birth_dawn', 'my_day', 'party'].includes(e.id)), S.directives.filter((x) => x.id === 'partying'), S.actions.find((a) => a.id === 'sleep').detours[0]]), hit = ['아이들', '어린이', '돌잔치', '백일잔치', '몇 살', '살이 됐', '한 살', '나이'].filter((w) => t.includes(w));
    return [!hit.length, hit.join()];
  });
  check('답례의 날 — 초콜릿을 받은 사람만 갚는다', () => {
    const r = wake(Q, 2188, 3, 14, { a_choco: true, a_int: 30 }), r0 = wake(Q, 2188, 3, 14, { a_int: 30 });
    const g = [r.vars.a_int, r.vars.it_cookie, r.vars.a_choco, said(r, '답례'), r0.vars.a_int, said(r0, '답례')];
    return [J(g) === J([30 + Y.reply, 1, false, true, 30, false]), J(g)];
  });
  check('메인 AI — 오늘과 이레 안의 일이 현황에 실린다. 합류 전인 사람의 생일은 이름도 안 나간다', () => {
    const line = (st) => (turn(TWO, st).send.promptBlock || '').split('\n').find((l) => l.startsWith('달력:')) || '';
    const a = line(on(TWO, 2187, 9, 13, { my_birth: '09-18', town_life: 1, plans: [`온천 가기 @${dayNo(2187, 9, 16) - dayNo(2187, 4, 1)}`] })), b = line(on(TWO, 2187, 7, 3)), c = line(on(TWO, 2187, 8, 20, { b_birth: '2187-5-13' })), d = line(on(TWO, 2187, 7, 14));
    return [a.includes('오늘 온달절(2일 연휴의 1일째)') && a.includes('9월 15일(토) 수확제') && a.includes('9월 16일(일) 약속 「온천 가기」') && a.includes('매니저의 생일') && b.includes('이레 안 7월 7일(토) 별맞이 밤') && !c.includes(PEOPLE[1].name) && d === '달력: 이레 안 7월 20일(금) 첫 발자국의 날', J([a, b, c, d])];
  });
  check('작은 것들 — 침묵의 날은 전기비가 없고, 첫 배양의 날은 하룻밤 더, 대일식은 낮에도 밤 배경, 별맞이는 친밀도', () => {
    const n = (m, d, v) => turn(Q, on(Q, m < 4 ? 2188 : 2187, m, d, v), { arm: ['sleep'] }).state.vars, V = SC.require('vn'), bg = (m, d) => V.stateScene(S, V.vnConfig(S), on(S, 2187, m, d, { time_epoch: epoch(2187, m, d, 12), location: '관리 사무실' }), { makeLookup: engine.makeLookup, mapView: SC.require('map').mapView }).words.time;
    const g = [n(9, 3, {}).acc_power, n(9, 4, {}).acc_power, n(3, 6, { grow_who: PEOPLE[1].name, grow_left: 9, power: 100 }).grow_left, bg(11, 8), bg(11, 9), n(7, 7, { a_int: 10 }).a_int];
    return [g[0] === 0 && g[1] === T.bill.power && g[2] === 7 && J(g[3]).includes('night') && !J(g[4]).includes('night') && g[5] === 10 + Y.star, J(g)];
  });
  check('일력 — 특별한 날 아침에 한 장. 연휴 둘째 날엔 안 나오고 온달절 뒤의 수확제에는 나온다. 한 해 결산은 섣달그믐에', () => {
    const pops = (st) => (st.papers?.now || []).map((p) => p.id + ':' + p.title), live = (st) => { st.papers = { on: {}, now: [], wait: [] }; return st; };
    const go = (y, m, d) => { const p = dateOf(dayNo(y, m, d) - 1); return turn(Q, live(on(Q, p.y, p.m, p.d, { interest_paid: true })), { arm: ['sleep'] }).state; }, a = go(2187, 9, 13), b = turn(Q, a, { arm: ['sleep'] }).state, c = turn(Q, b, { arm: ['sleep'] }).state, z = go(2187, 12, 31), n = go(2187, 7, 4);
    const g = [pops(a), pops(b), pops(c), pops(z), pops(n), a.papers.now[0]?.cal?.[1]];
    return [J(g) === J([['morning:온달절'], [], ['morning:수확제'], ['morning:결산의 밤', 'year:섹터 7 정제소'], [], [2187, 9, 13, '목']]), J(g)];
  });
  check('한 해를 통째로 — 366밤을 넘겨도 막히지 않고, 값이 범위 안이고, 휴일이 스무 번 온다', () => {
    let s = turn(Q, arrive(Q)).state, off = 0, fest = 0, parties = 0; const wrong = [], kinds = {};
    for (let i = 0; i < 366; i++) {
      s = withVars(s, { feed: 60, credits: Math.max(s.vars.credits, 3000), a_cond: Math.max(s.vars.a_cond, 40) });
      const pick = s.meta.pendingChoice ? pickN(Q, s, 1).state : null; if (pick) s = pick; if (s.vars.fest) fest++;
      const pay = canDo(Q, s, 'pay_interest') ? ['pay_interest', 'sleep'] : ['sleep'];
      const at0 = today(s); s = turn(Q, s, { arm: pay }).state;
      if (today(s) === at0) { parties++; s = turn(Q, s.meta.pendingChoice ? pickN(Q, s, 2).state : s, { arm: ['sleep'] }).state; }   // 생일과 100일 — 파티부터. 섣달그믐에는 송년회(고르는 것이 없다)
      if (s.vars.a_did === '휴일') off++; kinds[s.vars.a_did] = (kinds[s.vars.a_did] || 0) + 1;
      for (const v of Q.vars) { const x = s.vars[v.id]; if (v.type === 'int' && (!Number.isFinite(x) || x < v.min || x > v.max)) wrong.push(`${v.id}=${x}`); }
      if ((s.meta.failLines || []).length) wrong.push(J(s.meta.failLines).slice(0, 120));
    }
    const c = dateOf(Math.floor(s.vars.time_epoch / 1440));
    return [!wrong.length && off === 20 && fest === 8 && parties === 2 && s.vars.ye_seen === 2187 && c.y === 2188 && c.m === 4 && c.d === 1 && s.vars.day_seen !== '', wrong.slice(0, 4).join(' ') || J([off, fest, parties, [c.y, c.m, c.d], kinds])];
  });
  check('글 — 날마다 화면 글과 AI 글이 있고, 나이나 아이 이야기가 없다. 이름표가 안 겹친다', () => {
    const t = J([S.calendar, S.rules.events.filter((e) => /^(fest|big|my|reply)_/.test(e.id))]), hit = ['아이들', '어린이', '돌잔치', '백일잔치', '몇 살', '살이 됐', '@P'].filter((w) => t.includes(w)), miss = YEAR.filter((d) => !d.note || !d.tell || !d.icon).map((d) => d.id), long = YEAR.filter((d) => d.note.length > 60).map((d) => d.id);
    return [!hit.length && !miss.length && !long.length && new Set(YEAR.map((d) => d.id)).size === YEAR.length && new Set(YEAR.map((d) => d.label)).size === YEAR.length, J([hit, miss, long])];
  });
  // ═══ 🎊 송년회 — yearend.js ═══
  {
    const YE = require('./yearend'), E = T.yearend, keepNo = turnNo, say = (r) => String(r.send.promptBlock), pops = (st) => (st.papers?.now || []).filter((x) => x.id === 'yearend');   // 끝에서 turnNo를 되돌린다 — 뒤 시험의 굴림을 안 민다
    const YB = (() => { const q = JSON.parse(J(S)); delete q.rules.randomEvents; q.rules.events = q.rules.events.filter((e) => /^(ye_seen|yearend|party|my_day|tie_seen|date_end)$/.test(e.id)); return q; })();   // 송년회 · 생일 파티 · 방문의 사건만 켠 봇
    // 섣달그믐 아침의 세 식구 — 우유 100일 치(아즈키), 꿀 92일 치(아즈키 300 · 카나타 250), 식수 84일 치(카나타 2,400 · 아쿠아 300), 술 23일 치 · 연료 19일 치(아쿠아). 아쿠아가 세 번 쓰러졌다
    // 1등상 = 우유의 아즈키. 2등상 = 꿀에서 아즈키를 뺀 카나타. 3등상 = 식수에서 둘을 뺀 아쿠아
    const MADE = { a_y_milk: 1200, a_y_honey: 300, b_y_honey: 250, b_y_water: 2400, c_y_water: 300, c_y_liquor: 90, c_y_fuel: 400, a_y_down: 1, c_y_down: 3 }, [A, B, C] = PEOPLE, ZERO = Object.fromEntries(Object.keys(MADE).map((k) => [k, 0]));
    const CREW = { ye_seen: 0, b_in: true, c_in: true, a_mood: 50, b_mood: 50, c_mood: 50, a_sat: 50, b_sat: 50, c_sat: 50, a_int: 30, b_int: 30, c_int: 30, a_cond: 90, b_cond: 90, c_cond: 90, feed: 90, interest_paid: true, order_left: 0, visit_kind: 0, visit_who: '', a_birth: '2186-3-3', b_birth: '2186-3-3', c_birth: '2186-3-3' };
    const eve = (v = {}, y = 2187, m = 12, d = 31) => on(YB, y, m, d, { ...CREW, ...MADE, ...v }), see = (v, ks) => { const s = eve(v); return ks.map((k) => look(YB, s, k)); };
    const got = (s, was, k) => [A, B, C].map((p) => s.vars[p.id + '_' + k] - was.vars[p.id + '_' + k]), ALL3 = [A, B, C].map((p) => p.name).join(' · ');
    const FALL = '💫 꽈당상 — ' + C.name + '(올해 3번 쓰러졌다)', NOFALL = '💫 무사고상 — 식구 모두(올해 아무도 쓰러지지 않았다)';
    const SAYS = '🥇 1등상 — ' + A.name + '(우유 1,200병) · 🥈 2등상 — ' + B.name + '(꿀 250병) · 🥉 3등상 — ' + C.name + '(식수 300L) · ' + FALL;
    const NB = '\u00a0', CARD = '🥇' + NB + '1등상' + NB + '—' + NB + A.name + '(우유 1,200병) · 🥈' + NB + '2등상' + NB + '—' + NB + B.name + '(꿀 250병) · 🥉' + NB + '3등상' + NB + '—' + NB + C.name + '(식수 300L) · 💫' + NB + '꽈당상' + NB + '—' + NB + C.name + '(3번)';
    check('송년회 — 사람마다 상을 받는 모습 한 줄. 길이가 맞고, 서로 다르고, 이름과 안 쓰기로 한 말이 없다', () => {
      const bad = PEOPLE.flatMap((p) => { const v = p.prize; if (!v) return [p.name + ': 없음']; return [(v.length > 64 || v.length < 24) && '길이 ' + v.length, v.includes(p.name.slice(0, 2)) && '이름', /[.。]$/.test(v) && '끝의 마침표', /[{}"“”]|\d살|아이처럼|어린|소녀|소년|상품|선물/.test(v) && '안 쓰는 말'].filter(Boolean).map((x) => p.name + ': ' + x); });
      const same = PEOPLE.length - new Set(PEOPLE.map((p) => p.prize)).size, plain = YE.PLAIN.length;
      return [!bad.length && !same && plain >= 24 && plain <= 64, J([bad, same, PEOPLE.map((p) => (p.prize || '').length)])];
    });
    check('송년회 — 가장 많이 만든 품목 셋의 차례대로 1 · 2 · 3등상. 그 품목을 가장 많이 만든 사람이 받되 앞에서 받은 사람은 뺀다. 한 사람은 하나만', () => {
      const g = see({}, ['ye_g1', 'ye_w1', 'ye_g2', 'ye_w2', 'ye_g3', 'ye_w3', 'ye_top', 'ye_says', 'ye_names', 'ye_r_a', 'ye_r_b', 'ye_r_c']);
      // 둘째 품목(꿀)을 만든 사람이 1등상의 아즈키뿐이면 그 상은 건너뛰고, 셋째 품목의 상이 2등상이 된다
      const skip = see({ a_y_honey: 500, b_y_honey: 0, b_y_water: 1600, c_y_liquor: 0, c_y_fuel: 0 }, ['ye_top', 'ye_w1', 'ye_w2', 'ye_w3', 'ye_r_b', 'ye_r_c', 'ye_says']);
      const gone = see({ d_y_milk: 99999, d_y_down: 9, c_in: false }, ['ye_g1', 'ye_w1', 'ye_w3', 'ye_fw']), none = see(ZERO, ['ye_g1', 'ye_top', 'ye_says', 'ye_names', 'ye_lines']);   // 없는 식구는 안 센다 · 아무것도 못 만든 해
      const want = ['우유', A.name, '꿀', B.name, '식수', C.name, '우유 · 꿀 · 식수', SAYS, ALL3, 1, 2, 3], order = see({ ...ZERO, c_y_milk: 600, a_y_honey: 60, b_y_down: 1 }, ['ye_names'])[0];   // 이름은 등수 차례로, 농담 상만 받은 사람은 끝에
      return [J(g) === J(want) && J(skip) === J(['우유 · 꿀 · 식수', A.name, '', B.name, 2, 0, '🥇 1등상 — ' + A.name + '(우유 1,200병) · 🥈 2등상 — ' + B.name + '(식수 1,600L) · ' + FALL]) && J(gone) === J(['우유', A.name, '', A.name]) && J(none) === J(['', '', NOFALL, '', '']) && order === [C, A, B].map((p) => p.name).join(' · '), J([g, skip, gone, none, order])];
    });
    check('송년회 — 품목끼리는 하루 기준량으로 나눈 며칠 치로 견준다. 같으면 표의 앞 품목 · 먼저 온 식구. 숫자표의 by를 count로 바꾸면 개수 그대로', () => {
      const two = (bot, v) => { const s = withVars(fresh(bot), { ye_seen: 0, b_in: true, ...v }); return ['ye_g1', 'ye_w1', 'ye_g2', 'ye_w2'].map((k) => look(bot, s, k)); };
      const COUNT = (() => { T.yearend.by = 'count'; try { return buildSchema(DUO, Object.fromEntries(DUO.map((p) => [p.key, PICS[p.key] || PICS[PEOPLE[0].key]]))); } finally { T.yearend.by = 'days'; } })();
      const user = { a_y_milk: 1300, b_y_honey: 700 }, days = two(TWO, user), count = two(COUNT, user);   // 유저의 예 — 우유 1,300병은 108일 치, 꿀 700병은 117일 치
      const tie = see({ ...ZERO, a_y_milk: 120, b_y_milk: 120, b_y_honey: 60 }, ['ye_g1', 'ye_w1', 'ye_g2', 'ye_w2', 'ye_g3']), even = see({ ...ZERO, a_y_milk: 120, b_y_honey: 60 }, ['ye_g1', 'ye_g2']);
      return [J(days) === J(['꿀', B.name, '우유', A.name]) && J(count) === J(['우유', A.name, '꿀', B.name]) && J(tie) === J(['우유', A.name, '꿀', B.name, '']) && J(even) === J(['우유', '꿀']) && T.yearend.by === 'days', J([days, count, tie, even])];
    });
    check('송년회 — 하루 마감을 누르면 저녁 7시 휴게실로 가서 송년회부터. 모두 기분 · 포만도 · 친밀도가 오르고 받는 사람은 등수만큼 더. 다시 누르면 잔다', () => {
      const m = eve(), a = turn(YB, m, { arm: ['sleep'] }), b = turn(YB, a.state, {}), z = turn(YB, b.state, { arm: ['sleep'] }), p = say(a);
      const g = [today(a.state) === today(m), when(YB, a.state).slice(1), a.state.vars.location, got(a.state, m, 'mood'), got(a.state, m, 'sat'), got(a.state, m, 'int'), a.state.vars.ye_seen,
        p.includes('[아직 잠들지 않았다]') && p.includes('[송년회] 한 해의 마지막 저녁이다.') && p.includes('올해 가장 많이 만든 품목(차례대로): 우유 · 꿀 · 식수.') && p.includes(SAYS) && [A, B, C].every((x) => p.includes(x.name + ' — ' + x.prize)) && p.includes('꽈당상은 내년에는 쉬어 가며') && !p.includes('식구가 하나뿐'),
        say(b).includes('[송년회의 밤]') && !say(b).includes('[송년회] ') && say(b).includes(SAYS), got(b.state, a.state, 'mood'), today(z.state) - today(m), say(z).includes('[하루 마감]'), !!look(YB, z.state, 'ye_due'), say(turn(YB, z.state, {})).includes('송년회')];
      const M = E.prize.mood, I = E.prize.int;
      return [J(g) === J([true, '19:00', '휴게실', [E.all.mood + M[0], E.all.mood + M[1], E.all.mood + M[2] + E.joke.mood], [E.all.sat, E.all.sat, E.all.sat], [E.all.int + I[0], E.all.int + I[1], E.all.int + I[2]], 2187, true, true, [0, 0, 0], 1, true, false, false]), J(g)];
    });
    check('송년회 — 시상 한 장은 첫 답이 끝난 자리에: 가장 많이 만든 것 · 받는 사람 · 상 넷 · 단체 사진. 은 업적도 그때 이룬다', () => {
      const a = turn(YB, unfeat(eve()), { arm: ['sleep'] }).state, c = pops(a)[0] || {}, b = turn(YB, a, {}).state;
      const g = [pops(a).length, c.look, c.title, c.sub, c.text, c.amount, c.more, c.seal, (c.photo?.people || []).length, c.photo?.bg, Object.keys(a.ach.got).includes('yearend'), pops(b).length];
      return [J(g) === J([1, 'cert', '송년회 시상', '2187년 · 섹터 7 정제소', '가장 많이 만든 것 — 우유 · 꿀 · 식수', ALL3, CARD, '송년회', 3, 'bg.lounge', true, 0]), J(g)];
    });
    check('송년회 — 저녁이 되면 저절로 열린다: 정제소에 있으면 그 답 뒤에 열리고 다음 답이 시상이다. 밀브룩에 나가 있으면 기다리고, 한 해에 한 번이다. 열리자마자 하루 마감을 눌러도 시상부터', () => {
      const at = (v) => eve({ time_epoch: epoch(2187, 12, 31, 18), location: '부엌', ...v }), m = at({}), a = turn(YB, m, {}), b = turn(YB, a.state, {}), c = turn(YB, b.state, {});
      const wait = (v) => turn(YB, at(v), {}).state.vars.ye_seen;
      const s1 = turn(YB, a.state, { arm: ['sleep'] }), s2 = turn(YB, s1.state, { arm: ['sleep'] });   // 열리자마자 하루 마감을 눌러도 시상을 건너뛰지 않는다
      const g = [say(a).includes('[송년회] 한 해') || !say(a).includes('시상은 [송년회] 줄이 온 답에서만'), a.state.vars.ye_seen, a.state.vars.location, said(a.state, '오늘은 송년회다'), pops(a.state).length, got(a.state, m, 'sat'),
        say(b).includes('[송년회] 한 해의 마지막 저녁이다.') && say(b).includes(SAYS) && say(b).includes('오늘은 송년회다'), pops(b.state).length, say(c).includes('[송년회의 밤]'), got(c.state, a.state, 'mood'),
        wait({ location: '마을 중심가' }), wait({ time_epoch: epoch(2187, 12, 31, 15) }), wait({ cast_on: true }), wait({}, 0),
        today(s1.state) === today(m), say(s1).includes('[아직 잠들지 않았다] 휴게실에서 송년회가 막 시작된 참이다') && say(s1).includes('[송년회] 한 해의 마지막 저녁이다.'), pops(s1.state).length, got(s1.state, a.state, 'mood'), today(s2.state) - today(m), engine.armFastForward(YB, a.state, true).armed];
      return [J(g) === J([false, 2187, '휴게실', true, 0, [E.all.sat, E.all.sat, E.all.sat], true, 1, true, [0, 0, 0], 0, 0, 0, 2187, true, true, 1, [0, 0, 0], 1, false]), J(g)];
    });
    check('송년회 — 빨리 가기는 그날을 못 건너뛰고, 홈의 할 일과 달력에 적혀 있다. 다른 날에는 아무것도 없다', () => {
      const ff = engine.armFastForward(YB, eve(), true), run = engine.sendPhase(YB, engine.armFastForward(YB, eve({}, 2188, 12, 29), true).state, { rng: seededRng('ff', 31) }).state, c = dateOf(today(run));
      const home = screen(YB, eve()), plain = eve({}, 2187, 12, 30), close = S.calendar.marks.find((k) => k.id === 'close');
      const g = [ff.armed, String(ff.blocked).includes('송년회'), [c.m, c.d], home.includes('오늘 저녁은 송년회'), J(close.perks).includes('송년회') && close.note.includes('송년회'), !!look(YB, plain, 'ye_due'), screen(YB, plain).includes('송년회'), say(turn(YB, plain, {})).includes('[송년회')];
      return [J(g) === J([false, true, [12, 31], true, true, false, false, false]), J(g)];
    });
    check('송년회 — 식구의 생일과 겹친 날은 저녁에 생일 파티만 열리고, 하루 마감을 누르면 그때 송년회가 온다', () => {
      const m = eve({ b_birth: '2186-12-31', time_epoch: epoch(2187, 12, 31, 18), location: '부엌' }), a = turn(YB, m, {}).state, p = pickN(YB, a, 3), s1 = turn(YB, p.state, { arm: ['sleep'] }), s2 = turn(YB, s1.state, { arm: ['sleep'] });
      const g = [engine.pendingChoiceEvent(YB, a)?.id, a.vars.ye_seen, p.state.vars.ye_seen, today(s1.state) === today(m), s1.state.vars.ye_seen, say(s1).includes('[송년회] '), today(s2.state) - today(m)];
      return [J(g) === J(['party', 0, 0, true, 2187, true, 1]), J(g)];
    });
    check('송년회 — 이야기가 그 밤을 넘겨 버렸으면 새해 첫날 저녁에 하루 늦게 연다. 한 해 기록은 그 밤에 비운다', () => {
      const m = eve(), gone = turn(YB, m, { dayPassed: true }).state, d = dateOf(today(gone)), a = turn(YB, gone, { arm: ['sleep'] }), z = turn(YB, a.state, { arm: ['sleep'] }).state;
      const g = [[d.m, d.d], !!look(YB, gone, 'ye_due'), gone.vars.a_y_milk >= 1200, screen(YB, gone).includes('어제 못 연 송년회'), today(a.state) === today(gone), a.state.vars.ye_seen, say(a).includes('어제 못 연 송년회를 하루 늦게 연다') && say(a).includes('🥇 1등상 — ' + A.name), (pops(a.state)[0] || {}).sub,
        today(z) - today(gone), [A, B, C].flatMap((p) => Object.values(GOODS).map((x) => z.vars[p.id + '_y_' + x.v])).every((x) => x === 0), !!look(YB, z, 'ye_due')];
      return [J(g) === J([[1, 1], true, true, true, true, 2187, true, '2187년 · 섹터 7 정제소', 1, true, false]), J(g)];
    });
    check('송년회 — 혼자인 판은 1등상 하나뿐이다. 아무것도 못 만든 해에도 열리고, 아무도 안 쓰러진 해에는 모두가 무사고상을 받는다', () => {
      const solo = (v) => on(YB, 2187, 12, 31, { ye_seen: 0, a_mood: 50, a_cond: 90, feed: 90, interest_paid: true, order_left: 0, visit_kind: 0, visit_who: '', a_birth: '2186-3-3', ...v }), one = solo({ a_y_milk: 500, a_y_liquor: 20 }), a = turn(YB, one, { arm: ['sleep'] }), zero = turn(YB, solo({}), { arm: ['sleep'] }), card = pops(zero.state)[0] || {};
      const g = [look(YB, one, 'ye_says'), a.state.vars.a_mood - 50, say(a).includes('식구가 하나뿐이라') && !say(a).includes('꽈당상은'), look(YB, solo({}), 'ye_says'), zero.state.vars.a_mood - 50, card.amount, card.more, card.text, say(zero).includes('상을 받는 모습'), say(zero).includes('만들어 낸 것이 없어 등수 상은 없다')];
      return [J(g) === J(['🥇 1등상 — ' + A.name + '(우유 500병) · ' + NOFALL, E.all.mood + E.prize.mood[0] + E.joke.mood, true, NOFALL, E.all.mood + E.joke.mood, '식구 모두', '💫' + NB + '무사고상' + NB + '—' + NB + '식구 모두', '한 해의 웃음', false, true]), J(g)];
    });
    turnNo = keepNo;
  }
}

console.log('━━ 🍳 요리 · 🌱 밭 · 🐔 목장 · 🔧 시설 ━━');
{
  const Q = quiet(), D2 = quiet(TWO), { renderPanelTemplate } = SC.require('render'), party = SC.require('party');
  const food = (v) => Object.values(LARDER).map((id) => v[id]), full = { bean: 20, beet: 20, veg: 20, egg: 20, meat: 20, upg_kitchen: 3 };
  const night = (vars, sch = Q) => turn(sch, fresh(sch, { ...menu(), a_cond: 100, ...vars }), { arm: ['sleep'] }).state.vars;
  check('요리 서른다섯 — 재료를 표대로 쓰고, 담당의 생산이 표대로 늘고 준다(별미에 안 들어간 품목)', () => {
    const wrong = [];
    for (const [name, d] of DISHES) for (const job of Object.keys(GOODS)) {
      const v = night({ ...full, menu_1: name, a_job: job }), base = T.goods[job].q;
      const used = Object.keys(LARDER).every((g, i) => food(v)[i] === 20 - (d.need[g] || 0));
      if (v.ate !== name || !used || v.a_got !== base + (d.up[job] || 0)) wrong.push(J([name, job, v.ate, food(v), v.a_got]));
    }
    return [!wrong.length, wrong[0] || `${DISHES.length}가지 × 담당 다섯`];
  });
  check('두 명이면 재료도 두 사람 몫 — 하나 모자라면 사료를 먹고 재료도 안 줄어든다', () => {
    const two = { b_in: true, b_cond: 100, menu_1: '콩 스튜' }, a = night({ ...two, bean: 2 }, D2), b = night({ ...two, bean: 1 }, D2);
    return [J([a.ate, a.bean, a.a_got, b.ate, b.bean, b.a_got]) === J(['콩 스튜', 0, 14, PLAIN, 1, 12]), J([a.ate, a.bean, a.a_got, b.ate, b.bean, b.a_got])];
  });
  check('기분 — 좋아하는 재료가 든 요리는 그 사람만 +2, 두 가지면 모두 +2 · 세 가지면 +4', () => {
    const m = (vars, id = 'a_mood') => night({ b_in: true, b_cond: 100, a_mood: 50, b_mood: 50, a_job: '식수', b_job: '식수', ...full, ...vars }, D2)[id] - 46;   // 일한 날 −4가 바탕
    const g = [m({ menu_1: '콩 스튜' }), m({ menu_1: '콩 스튜' }, 'b_mood'), m({ menu_1: '사탕무 조림' }, 'b_mood'), m({ menu_1: '고기 구이' }), m({ menu_1: '콩 그라탱' }), m({ menu_1: '콩 그라탱' }, 'b_mood'), m({ menu_1: '농장 정식' }, 'b_mood'), m({ menu_1: '별미 보양 전골' })];
    return [J(g) === J([2, 0, 2, 0, 4, 2, 6, 4]), J(g)];
  });
  check('부엌 단계가 모자란 요리는 사료가 된다 — 단계마다 새 요리가 열린다', () => {
    const wrong = DISHES.flatMap(([name, d]) => [0, 1, 2, 3].filter((lv) => (night({ ...full, upg_kitchen: lv, menu_1: name }).ate === name) !== (lv >= d.lv)).map((lv) => `${name} Lv${lv}`));
    return [!wrong.length, wrong.join(', ') || [0, 1, 2, 3].map((lv) => DISHES.filter((x) => x[1].lv === lv).length).join(' · ') + '가지'];
  });
  check('식단 미리보기 — 재료가 떨어지는 날부터 ⚠, 같은 재료를 나눠 쓰는 날도 차례로 센다', () => {
    const s = sunday(S, { bean: 3, beet: 1, veg: 0, meat: 0, menu_1: '콩 스튜', menu_2: '사탕무 조림', menu_3: '사탕무 조림', menu_4: '콩 스튜', menu_5: '콩 스튜', menu_6: '콩 스튜' });
    const g = [1, 2, 3, 4, 5, 6].map((k) => !!look(Q, s, `cook_${k}`)), say = look(Q, s, 'menu_3_say'), lock = look(Q, withVars(s, { menu_3: '농장 정식', beet: 9 }), 'menu_3_say');
    return [J(g) === J([true, true, false, true, true, false]) && say.includes('재료가 모자라') && lock.includes('부엌 단계'), J(g) + ' ' + say + ' / ' + lock];
  });
  check('미리보기 = 실제 — 무작위 식단 80주를 보내 보면 ✓한 날만 그 요리가 나온다', () => {
    const rng = seededRng('tycoon', 'menu', 1), any = (l) => l[Math.floor(rng() * l.length)], wrong = [];
    for (let i = 0; i < 80; i++) {
      const vars = { upg_kitchen: Math.floor(rng() * 4), b_in: rng() < 0.5 };
      for (const id of Object.values(LARDER)) vars[id] = Math.floor(rng() * 9);
      for (let k = 1; k <= 6; k++) vars[`menu_${k}`] = any([EMPTY, ...DISHES.map((x) => x[0])]);
      let s = withVars(fresh(D2), { ...vars, a_job: '식수', b_job: '식수', feed: 90 });
      const plan = [1, 2, 3, 4, 5, 6].map((k) => (look(D2, s, `cook_${k}`) ? s.vars[`menu_${k}`] : PLAIN));
      for (let k = 0; k < 6; k++) { s = turn(D2, s, { arm: ['sleep'] }).state; if (s.vars.ate !== plan[k]) wrong.push(`${i}주 ${k + 1}일 ${plan[k]}≠${s.vars.ate}`); if (food(s.vars).some((n) => n < 0)) wrong.push('재료 음수'); }
    }
    return [!wrong.length, wrong[0] || '480일'];
  });
  check('수확 — 토요일 밤에만, 밭 단계대로 구획 3·4·5·6곳에서 2·3·3·4개씩 · 안 열린 구획은 안 센다 · 칸은 30까지', () => {
    const run = (vars) => { let s = fresh(Q, { ...menu(), bean: 0, beet: 0, veg: 0, egg: 0, meat: 0, plot_1: '콩', plot_2: '채소', plot_3: '콩', plot_4: '사탕무', plot_5: '콩', plot_6: '채소', a_job: '우유', feed: 90, ...vars }); const log = []; for (let i = 0; i < 7; i++) { s = turn(Q, s, { arm: ['sleep'] }).state; log.push(J(food(s.vars))); } return log; };
    const g = [0, 1, 2, 3].map((lv) => run({ upg_field: lv })), max = run({ bean: 28, upg_field: 3, plot_2: EMPTY, plot_6: EMPTY });
    return [g.every((l, lv) => l.slice(0, 5).every((x) => x === '[0,0,0,0,0]') && l[5] === [[4, 0, 2, 2, 0], [6, 3, 3, 2, 0], [9, 3, 3, 2, 0], [12, 4, 8, 2, 0]].map(J)[lv] && l[6] === l[5]) && max[5] === '[30,4,0,2,0]', g.map((l) => l[5]).join(' ') + ' ' + max[5]];
  });
  check('농장 담당 — 구획 셋을 돌며 하나씩에 계란 하나, 목장을 지었으면 고기도 하나, 사료 4포대. 밭이 넓어도 하루 셋이고 엿새면 구획마다 고루 간다', () => {
    const v = (vars) => night({ bean: 0, beet: 0, veg: 0, egg: 0, a_job: '농장', feed: 10, weather: '흐림', ...vars }), a = v({}), b = v({ upg_ranch: 1, plot_1: '채소', plot_2: '채소', plot_3: '채소' });
    const six = (n) => { const got = [0, 0, 0], s = fresh(Q, { upg_field: n, plot_1: '콩', plot_2: '콩', plot_3: '사탕무', plot_4: '채소', plot_5: '사탕무', plot_6: '채소' }); for (let d = 1; d <= 6; d++) { ['bean', 'beet', 'veg'].forEach((c, i) => { got[i] += look(Q, s, `${c}_walk`); }); s.vars.time_epoch += 1440; } return got; }, w = [0, 1, 2, 3].map(six);
    return [J([food(a), a.feed, food(b)]) === J([[2, 1, 0, 1, 0], 13, [0, 0, 3, 1, 1]]) && w.every((x) => x.reduce((p, q) => p + q) === 18) && J(w[0]) === J([12, 6, 0]) && J(w[3]) === J([6, 6, 6]) && w[1][2] >= 4 && w[2][1] >= 6, J([food(a), a.feed, food(b), w])];
  });
  check('목장 — 단계마다 우리 하나(반반이면 계란 2·4·6·8과 고기 0·2·4·6), 일요일 밤 새 먹이, 사료 주문도 먹이를 더 센다', () => {
    const g = [0, 1, 2, 3].map((lv) => { const s = nights(Q, fresh(Q, { ...menu(), upg_ranch: lv, egg: 0, feed: 60 }), 6), z = turn(Q, s, { arm: ['sleep'] }).state; return [s.vars.egg, s.vars.meat, s.vars.feed - z.vars.feed, look(Q, withVars(s, { feed: 0 }), 'lack_feed')]; });
    return [J(g) === J([[2, 0, 1, 8], [4, 2, 2, 10], [6, 4, 2, 10], [8, 6, 3, 12]]), J(g)];
  });
  check('우리 — 고른 대로 계란과 고기가 갈리고 합은 늘 같다(2 · 6 · 10 · 14). 안 지은 우리는 안 센다. 안 열린 칸은 못 고른다', () => {
    const at = (v) => { const s = nights(Q, fresh(Q, { ...menu(), egg: 0, meat: 0, feed: 60, ...v }), 6); return [s.vars.egg, s.vars.meat]; }, put = (v, id, to) => party.applyPartyPick(Q, fresh(Q, v), id, to).ok;
    const g = [at({ upg_ranch: 1, pen_1: '고기', pen_2: '고기' }), at({ upg_ranch: 3, pen_1: '계란', pen_2: '계란', pen_3: '계란' }), at({ upg_ranch: 3, pen_1: '고기', pen_2: '고기', pen_3: '고기' }), at({ upg_ranch: 2, pen_1: '계란', pen_2: '고기' })];
    const p = [put({}, 'pen_1', '고기'), put({ upg_ranch: 1 }, 'pen_1', '고기'), put({ upg_ranch: 1 }, 'pen_2', '계란'), put({}, 'plot_4', '콩'), put({ upg_field: 1 }, 'plot_4', '콩'), put({ upg_field: 1 }, 'plot_4', EMPTY), put({ upg_field: 1 }, 'plot_5', '콩')];
    return [J(g) === J([[2, 4], [14, 0], [2, 12], [6, 4]]) && J(p) === J([false, true, false, false, true, true, false]), J([g, p])];
  });
  check('밭과 목장을 올리면 — 그 자리에서 구획과 우리가 열리고, 무엇이 생겼는지 이야기에 적힌다', () => {
    const buy = (id, v) => { const s = sunday(S, { credits: 9000, interest_paid: true, ...v }), r = party.applyUpgrade(S, s, id); Object.assign(s.vars, r.changes); return [look(S, s, 'plots_open'), look(S, s, 'ranch_egg') + look(S, s, 'ranch_meat'), engine.renderTemplate(S.party.tabs.find((t) => t.id === 'works').items.find((x) => x.var === id).inject, engine.makeLookup(S, s.vars))]; };
    const g = [buy('upg_field', {}), buy('upg_field', { upg_field: 2 }), buy('upg_ranch', {}), buy('upg_ranch', { upg_ranch: 2 })];
    return [J(g) === J([[4, 2, '[시설] 밭을 넓혀 4구획이 됐다 — 새 구획에는 채소를 심었다.'], [6, 2, '[시설] 밭을 넓혀 6구획이 됐다 — 새 구획에는 사탕무를 심었다.'], [3, 6, '[시설] 목장에 닭장을 새로 짓고 닭을 들였다.'], [3, 14, '[시설] 목장에 칠면조 우리를 새로 짓고 칠면조를 들였다.']]), J(g)];
  });
  check('숙소 · 창고 — 밤마다 컨디션 +단계, 용량이 표대로 넓어진다', () => {
    const bed = [0, 1, 2, 3].map((k) => night({ a_cond: 60, upg_quarters: k }).a_cond), cap = [0, 1, 2, 3].map((k) => night({ milk: 75, upg_store: k, a_mood: 50 }).milk), at = [0, 3].map((k) => look(Q, fresh(Q, { upg_store: k }), 'liquor_cap'));
    return [J([bed, cap, at]) === J([[50, 51, 52, 53], [80, 87, 87, 87], [26, 66]]), J([bed, cap, at])];
  });
  check('새 시설의 효과 — 욕실 · 휴게실 · 생산실 · 사무실 · 차고 · 하역장, 단계마다 표대로', () => {
    const LV = [0, 1, 2, 3], work = (x) => night({ a_job: '식수', a_mood: 50, ...menu(), ...x }).a_mood;
    const bath = LV.map((k) => work({ upg_bath: k }) - work({})), rest = LV.map((k) => night({ a_job: '농장', a_mood: 50, ...menu(), upg_bath: k }).a_mood - night({ a_job: '농장', a_mood: 50, ...menu() }).a_mood);
    const lounge = LV.map((k) => [2, 0, -2].map((c) => work({ a_care: c, upg_lounge: k }) - work({ a_care: c })));
    const hi = LV.map((k) => [50, 30].map((m) => look(Q, fresh(Q, { a_job: '꿀', a_mood: m, upg_made: k }), 'a_hi')));
    const office = LV.map((k) => look(Q, fresh(Q, { upg_office: k }), 'order_bonus')), garage = LV.map((k) => look(Q, fresh(Q, { trip: '언덕 전망대', been_overlook: true, weather: '흐림', upg_garage: k }), 'trip_mood')), home = look(Q, fresh(Q, { trip: EMPTY, upg_garage: 3 }), 'trip_mood');
    const dock = LV.map((k) => look(Q, fresh(Q, { feed: 0, upg_dock: k }), 'supply_cost') / look(Q, fresh(Q, { feed: 0 }), 'lack_feed'));
    const buy = turn(Q, sunday(S, { ...menu(), feed: 0, credits: 1000, upg_dock: 3 }), { arm: ['buy_supply'] }).state.vars;
    const got = { bath, rest, lounge, hi, office, garage, home, dock, buy: [buy.way_feed, buy.credits] };
    return [J(got) === J({ bath: T.bath, rest: T.bath, lounge: LV.map((k) => [T.lounge[k], 0, 0]), hi: LV.map((k) => [20, 5].map((m) => m + Math.round(T.made[k] * 100))), office: T.office.map((x) => 150 + x), garage: T.garage.map((x) => 1 + x), home: 0, dock: T.dock, buy: [8, 1000 - 8 * T.dock[3]] }), J(got)];
  });
  // ═══ 🧀 가공실 — craft.js ═══
  const { MADE } = require('./craft'), CR = T.craft, STOCKED = { milk: 100, milk_val: 1000, honey: 30, honey_val: 600, liquor: 20, liquor_val: 500, water: 150, water_val: 450, fuel: 90, fuel_val: 450, market: '—' };
  const vat = (st, n) => pick(Q, st, [`vat_${n}_on`, `vat_${n}_left`, `vat_${n}_val`]);
  check('가공실 표 — 생산품마다 둘(1단계 · 2단계), 드는 수는 첫 창고에도 들어가고 2단계가 더 남는다. 통은 단계만큼', () => {
    const wrong = Object.keys(GOODS).filter((j) => { const [a, b] = MADE.filter((m) => m.from === j).sort((x, y) => x.lv - y.lv); return !(a.lv === 1 && b.lv === 2 && b.up > a.up && b.need > a.need && b.need <= T.goods[j].store[0]); });
    return [!wrong.length && MADE.length === 10 && J(CR.vats) === '[0,1,2,3]' && T.cost.가공실.length === 3 && new Set(MADE.map((m) => m.v)).size === 10, wrong.join() || MADE.map((m) => `${m.from}→${m.name}`).join(' ')];
  });
  check('가공통에 넣기 — 재고와 든 값이 몫만큼 빠지고 등급대로 값이 정해진다. 시세는 안 탄다', () => {
    const a = turn(Q, sunday(S, { ...STOCKED, upg_craft: 1, vat_1: '치즈', market: '우유 −2' }), { arm: ['craft_go'] }), b = turn(Q, sunday(S, { ...STOCKED, upg_craft: 1, vat_1: '치즈', market: '우유 +2' }), { arm: ['craft_go'] });
    const v = a.state.vars, want = Math.round(400 * 1.25), hi = turn(Q, sunday(S, { ...STOCKED, milk_val: 1500, upg_craft: 1, vat_1: '치즈' }), { arm: ['craft_go'] }).state.vars;
    return [v.milk === 60 && v.milk_val === 600 && v.vat_1_on === '치즈' && v.vat_1_left === 6 && v.vat_1_val === want && b.state.vars.vat_1_val === want && hi.vat_1_val === 750 && a.send.promptBlock.includes('[가공실] 통에 넣었다 — 우유 40병 → 치즈 10덩이. 엿새 뒤에 꺼낸다.'), J([v.milk, v.milk_val, v.vat_1_val, hi.vat_1_val])];
  });
  check('가공통 — 두 통이 같은 재료면 앞 통 몫을 빼고 잰다. 같은 것은 한 통만. 돌아가는 통에는 못 넣는다', () => {
    const go = (more) => { const s = sunday(S, { ...STOCKED, upg_craft: 3, ...more }), n = look(Q, s, 'craft_can'), r = n ? turn(Q, s, { arm: ['craft_go'] }).state : s; return [n, r.vars.vat_1_on, r.vars.vat_2_on, r.vars.vat_3_on, r.vars.milk, r]; };
    const two = go({ vat_1: '버터', vat_2: '치즈' }), few = go({ milk: 80, milk_val: 640, vat_1: '버터', vat_2: '치즈' }), same = go({ vat_1: '치즈', vat_2: '치즈', vat_3: '위스키' }), again = canDo(Q, withVars(two[5], { milk: 200, milk_val: 1600 }), 'craft_go');
    const other = look(Q, withVars(two[5], { milk: 200, milk_val: 1600, vat_3: '치즈' }), 'vat_3_say'), low = go({ upg_craft: 1, vat_1: '버터', vat_2: '치즈' });
    return [J(two.slice(0, 5)) === '[2,"버터","치즈","비움",10]' && J(few.slice(0, 5)) === '[1,"버터","비움","비움",30]' && J(same.slice(0, 5)) === '[2,"치즈","비움","위스키",60]' && !again && /같은 것은 한 통만/.test(other) && low[0] === 0, J([two.slice(0, 5), few.slice(0, 5), same.slice(0, 5), again, other, low[0]])];
  });
  check('가공통 — 일요일에 넣으면 토요일 아침, 월요일에 넣으면 일요일 아침에 나온다. 고른 것은 남고 통은 빈다. 나온 말은 그날만', () => {
    const put = (st) => turn(Q, st, { arm: ['craft_go'] }).state, sun = put(sunday(S, { ...STOCKED, upg_craft: 2, vat_1: '치즈', vat_2: '위스키' })), five = nights(Q, sun, 5), six = nights(Q, sun, 6), seven = nights(Q, sun, 7), mon = nights(Q, put(nights(Q, sunday(S, { ...STOCKED, upg_craft: 1, vat_1: '치즈' }), 1)), 6);
    const v = six.vars;
    return [when(Q, five).startsWith('금') && five.vars.made_cheese === 0 && when(Q, six).startsWith('토') && v.made_cheese === 10 && v.made_whisky === 6 && v.craft_val === sun.vars.vat_1_val + sun.vars.vat_2_val && v.craft_n === 2 && v.made_cheese_ok && !v.made_butter_ok && v.vat_1_on === '비움' && v.vat_1 === '치즈' && v.craft_out === '치즈 10덩이 · 위스키 6병' && seven.vars.craft_out === '' && seven.vars.craft_val === v.craft_val && when(Q, mon).startsWith('일') && mon.vars.made_cheese === 10,
      J([when(Q, six), v.craft_out, v.craft_val, when(Q, mon), mon.vars.made_cheese])];
  });
  check('가공품 출하 — 일요일에만, 시세 없이 그 값 그대로. 정산서에 따로 적히고 재고가 빈다. 살림이 급할 때 팔 것으로도 센다', () => {
    const s = sunday(S, { upg_craft: 1, made_cheese: 10, craft_val: 500, market: '우유 −2', credits: 100, wk_start: 100 }), r = turn(Q, s, { arm: ['sell_craft'] }), v = r.state.vars, broke = { milk: 0, milk_val: 0, credits: 2, feed: 0, owed: 100, ...menu() };
    return [v.credits === 600 && v.wk_craft === 500 && look(Q, r.state, 'wk_net') === 500 && look(Q, r.state, 'wk_inv') === 0 && v.made_cheese === 0 && v.craft_val === 0 && !canDo(Q, r.state, 'sell_craft') && !canDo(Q, nights(Q, s, 1), 'sell_craft') && r.send.promptBlock.includes('가공실에서 만든 것을 내다 팔았다 — 치즈 10덩이')
      && !!look(Q, sunday(S, broke), 'relief_ok') && !look(Q, sunday(S, { ...broke, craft_val: 900 }), 'relief_ok'), J([v.credits, v.wk_craft, look(Q, r.state, 'wk_net'), look(Q, r.state, 'wk_inv'), v.made_cheese, v.craft_val, canDo(Q, r.state, 'sell_craft'), canDo(Q, nights(Q, s, 1), 'sell_craft'), r.send.promptBlock.includes('치즈 10덩이'), look(Q, sunday(S, broke), 'relief_ok'), look(Q, sunday(S, { ...broke, craft_val: 900 }), 'relief_ok')])];
  });
  check('가공실 화면 — 짓기 전에는 까닭을, 지으면 재료 · 값 · 모자란 수를. 장터의 가공품 줄과 현황 글은 지은 뒤에만. 빨리 가기에도 통은 돈다', () => {
    const none = sunday(S, { ...STOCKED }), one = sunday(S, { ...STOCKED, upg_craft: 2, vat_1: '치즈', vat_2: '꿀빵', honey: 10, honey_val: 170, order_good: '우유', order_left: 70, order_weeks: 1 });
    const a = screen(Q, none, 'craft', 'vat_1'), b = screen(Q, one, 'craft', 'vat_1'), miss = [[a, '시설에서 가공실을 지으면'], [a, '🔒 치즈 가공실 1단계부터'], [b, '우유 40병 → 치즈 10덩이. 그냥 팔면 400cr · 가공하면 500cr'], [b, '🔒 꿀 10/25'], [b, '납품 몫이 모자라진다'], [b, '★'], [b, '1통 넣기'], [b, '3번 통 비움 가공실 3단계에서 놓인다'], [screen(Q, one, 'shop'), '가공품 출하'], [screen(Q, one), '가공통에 넣을 수 있다']].filter(([t, x]) => !t.includes(x)).map((x) => x[1]);
    const said = turn(Q, none, {}).send.promptBlock, said2 = turn(Q, one, {}).send.promptBlock, ran = turn(Q, turn(Q, nights(Q, one, 1), { arm: ['craft_go'] }).state, { ff: true }).state;
    return [!miss.length && !screen(Q, none, 'shop').includes('가공품') && !said.includes('가공') && said2.includes('가공실 통이 비어 있다') && ran.vars.vat_1_left < 6, J([miss, ran.vars.vat_1_left, when(Q, ran)])];
  });
  check('시설 열다섯 — 값이 숫자표와 같고 끝 단계에서 멈춘다 · 일요일에만', () => {
    const ids = { 정제실: 'upg_refine', 숙소: 'upg_quarters', 부엌: 'upg_kitchen', 창고: 'upg_store', 밭: 'upg_field', 목장: 'upg_ranch', 보일러: 'upg_boiler', 배양조: 'upg_tank', 욕실: 'upg_bath', 휴게실: 'upg_lounge', 생산실: 'upg_made', 사무실: 'upg_office', 차고: 'upg_garage', 하역장: 'upg_dock', 가공실: 'upg_craft' }, wrong = [];
    for (const [k, id] of Object.entries(ids)) {
      const got = [...T.cost[k], 0].map((_, lv) => { const r = party.applyUpgrade(Q, sunday(S, { credits: 9000, [id]: lv }), id); return r.ok ? 9000 - r.changes.credits : '끝'; });
      if (J(got) !== J([...T.cost[k], '끝'])) wrong.push(k + J(got));
      if (party.applyUpgrade(Q, fresh(Q, { credits: 9000 }), id).ok) wrong.push(k + ' 평일');
    }
    return [!wrong.length && S.party.tabs.find((t) => t.id === 'works').items.length === 15, wrong.join(' ') || '열다섯 곳'];
  });
  check('패널에서 같은 요리를 여러 날, 같은 작물을 여러 구획에 놓을 수 있다', () => {
    let s = fresh(Q, { ...menu(), plot_1: '콩', plot_2: EMPTY });
    const put = (v, x) => { const r = party.applyPartyPick(Q, s, v, x); if (r.ok) s = withVars(s, r.changes); return r.ok; };
    const okAll = put('menu_1', '콩 스튜') && put('menu_2', '콩 스튜') && put('plot_2', '콩') && put('menu_3', EMPTY);
    return [okAll && s.vars.menu_1 === '콩 스튜' && s.vars.menu_2 === '콩 스튜' && s.vars.plot_1 === '콩' && s.vars.plot_2 === '콩', J([s.vars.menu_1, s.vars.menu_2, s.vars.plot_1, s.vars.plot_2])];
  });
  check('태블릿 — 식단 앱(칸마다 되는지 · 잠긴 요리) · 밭 앱 · 현황', () => {
    const s = sunday(S, { bean: 1, beet: 0, veg: 0, egg: 0, meat: 0, ...menu(), menu_1: '콩 스튜', menu_2: '콩 스튜' }), a = screen(Q, s, 'cook', 'menu_2'), b = screen(Q, fresh(Q, { upg_ranch: 2, upg_field: 1 }), 'field'), c = String(engine.sendPhase(Q, fresh(Q), { rng: seededRng('t', 1, 's') }).promptBlock);
    const miss = [[a, '월요일 콩 스튜 우유 +2 · 포만 +22'], [a, '화요일 콩 스튜 재료가 모자라 사료'], [a, '수요일 비움 사료 · 포만 +12'], [a, '🔒 농장 정식 부엌 Lv2부터'], [a, '재료 한 가지 콩 스튜 ★ 콩 → 우유 +2 · 포만 +22'], [a, '채소 수프 채소 → 식수 +5 · 포만 +16'], [a, '별미 — 안 들어간'], [b, '구획마다 3개'], [b, '4구획 콩 사탕무 채소 비움 5구획'], [b, '시설에서 밭을 2단계로 올리면 열린다 🐔 닭장'], [b, '🦆 오리 우리 계란 반반 고기 매주 계란 2개 · 고기 2개 🦃 칠면조 우리'], [b, '시설에서 목장을 3단계로 올리면 생긴다'], [b, '수확 콩 +6 사탕무 +3 채소 +3 계란 +6 고기 +4'], [b, '목장 닭 · 오리 매주 계란 6개 · 고기 4개 · 먹이 사료 1포대'], [c, '오늘 식탁 콩 스튜'], [c, '콩 4 사탕무 2 채소 0 계란 2'], [c, '밭 3구획 · 목장 암탉 두 마리']].filter(([t, w]) => !t.includes(w)).map((x) => x[1]);
    return [!miss.length && !/undefined|NaN|[{}]/.test(a + b), miss.join(' / ') || a.slice(0, 160)];
  });
  check('보조는 재료 · 식단 · 밭 · 시설을 못 바꾼다', () => {
    const v = turn(Q, fresh(Q), { changes: { bean: 30, menu_1: '농장 정식', plot_1: '채소', upg_kitchen: 3 } }).state.vars;
    return [v.bean === 4 && v.menu_1 === '콩 스튜' && v.plot_1 === '콩' && v.upg_kitchen === 0, J([v.bean, v.menu_1, v.plot_1, v.upg_kitchen])];
  });
}

console.log('━━ 📋 시세 · 납품 주문 ━━');
{
  const Q = quiet(), { renderPanelTemplate } = SC.require('render');
  /** 무작위 사건만 뺀 사본 — 첫 시세 · 첫 주문은 들어온다 */
  const newsOnly = (schema = S) => { const q = JSON.parse(J(schema)); delete q.rules.randomEvents; return q; };
  const N = newsOnly(), TEXTS = MARKETS.map((m) => m.text), live = { feed: 50, owed: 0, power: 100, a_cond: 100, a_sat: 100 };
  const run = (vars, arm, st = sunday(S, { credits: 0, milk: 0, milk_val: 0, ...vars })) => turn(Q, st, { arm }).state.vars;
  const up = (j) => MARKETS.find((m) => m.up.includes(j)).text, down = (j) => MARKETS.find((m) => m.down.includes(j)).text;
  check('첫 응답 뒤 — 이달 시세와 첫 주문이 들어온다 (⏩로 일요일에 닿아 받으면 그날은 안 센다)', () => {
    const a = turn(N, fresh(N), {}).state, b = turn(N, fresh(N, live), { ff: true }).state, c = turn(N, a, {}).state;
    const g = [TEXTS.includes(a.vars.market), a.vars.order_left === T.goods[a.vars.order_good].order, a.vars.order_weeks, look(N, b, 'weekday'), b.vars.order_weeks, b.vars.order_next];
    const same = ['market', 'order_good', 'order_weeks'].every((k) => a.vars[k] === c.vars[k]);
    return [J(g) === J([true, true, 2, '일', 3, '없음']) && same && J(a.meta.pendingNotifies).includes('시세표'), J([a.vars.market, a.vars.order_good, ...g])];
  });
  check('첫 주문은 고른 배합의 품목 — 다섯 다, 단추만 눌러도 기한(4월 15일) 전에 다 모인다. 첫 주가 지나 들어온 판은 굴린다', () => {
    const log = [], rolled = new Set();
    MIX.forEach((m, i) => {
      const s0 = turn(N, ['pick_who_' + PEOPLE[i % PEOPLE.length].id, 'pick_mix_' + (i + 1)].reduce((x, id) => engine.runInstant(N, x, id).state, arrive(N))).state, g = GOODS[m.job].v;
      let s = s0, at = 0; for (let k = 1; k <= 13 && !at; k++) { s = nights(N, s, 1); if (s.vars[g] >= T.goods[m.job].order) at = k + 1; }
      const paid = engine.runInstant(N, s, 'deliver').state.vars, home = (x) => screen(N, x);
      if (s0.vars.order_good !== m.job || s0.vars.order_left !== T.goods[m.job].order || look(N, s0, 'order_due') !== '다다음 주 일요일까지' || !at || at > 14 || paid.order_left !== 0 || paid.fame - s.vars.fame !== T.fame.order || paid.wk_order !== T.fame.bonus[0]
        || !home(s0).includes(`첫 납품 — ${m.job} 0/${T.goods[m.job].order}`) || home(s0).includes('창고에 0') || !home(s).includes('납품할 몫이 다 모였다') || home(s).includes('첫 납품 —')) log.push([m.job, s0.vars.order_good, at, paid.order_left, paid.fame - s.vars.fame, paid.wk_order, home(s).slice(60, 260)]);
    });
    const late = fresh(N, { time_epoch: fresh(N).vars.time_epoch + 9 * 1440 }); for (let k = 0; k < 30; k++) rolled.add(turn(N, late).state.vars.order_good);
    return [!log.length && rolled.size >= 4, J(log) + ' 늦게 들어온 판: ' + [...rolled].join('·')];
  });
  check('첫 주문의 톡 — 까닭을 한마디 적어 한 번만 온다(월요일에 또 안 온다). 다음 주문도 한 번씩, 까닭 없이', () => {
    const M = SC.require('messenger'), log = [];
    MIX.forEach((m, i) => {
      const s0 = turn(N, engine.runInstant(N, arrive(N), 'pick_mix_' + (i + 1)).state).state, got = (s) => M.appView(N, s).rooms.flatMap((r) => r.msgs.filter((x) => ['새 납품 주문', '술 주문', '대목 주문', '대목 술 주문'].includes(x.title)).map((x) => [r.name, x.body]));
      // 알림방은 스무 통을 남긴다. 개인 의뢰가 끼어 첫 주문이 밀려나기 전에 매일 실제로 도착한 주문을 센다.
      const a = got(s0), b = got(nights(N, s0, 3)), c = [...a], who = m.job === '술' ? '브램 머서' : '섹터 7 협동조합';
      let st = s0;
      for (let day = 0; day < 30; day++) {
        st = nights(N, st, 1);
        const just = { ...st, msgr: { ...st.msgr, rooms: st.msgr.rooms.map((r) => ({ ...r, msgs: r.msgs.filter((msg) => msg.d === Math.floor(st.vars.time_epoch / 1440)) })) } };
        c.push(...got(just));
      }
      if (a.length !== 1 || a[0][0] !== who || !a[0][1].includes(`첫 주문은 ${m.job === '술' ? '술이다' : m.job + '로'}`) || !a[0][1].includes('150cr') || J(a) !== J(b) || c.length !== 3 || c.filter((x) => x[1].includes('첫 주문')).length !== 1) log.push([m.job, a, b.length, c.length]);
    });
    return [!log.length, J(log)];
  });
  check('60주를 돌려 — 시세는 달마다 한 번, 주문은 2주마다(대목 앞은 2~3주), 늘 일요일 아침 예고 그대로 월요일부터. 대목은 한 해에 여섯', () => {
    let s = turn(N, fresh(N), {}).state; const wrong = [], months = [], orders = [], feasts = []; let ups = new Set();
    for (let d = 0; d < 420; d++) {
      const was = s, day = look(N, s, 'weekday'), m0 = look(N, s, 'month');
      s = turn(N, withVars(s, live), { arm: ['sleep'] }).state; if (look(N, s, 'weekday') === day) s = turn(N, s, { arm: ['sleep'] }).state;   // 생일의 저녁 — 다시 눌러야 잔다
      const changed = s.vars.market !== was.vars.market, ordered = s.vars.order_weeks > was.vars.order_weeks;
      if ((changed || ordered) && day !== '일') wrong.push(`${day} 밤에 바뀜`);
      if (was.vars.market_next !== '—') { if (day !== '일' || s.vars.market !== was.vars.market_next) wrong.push('시세 예고와 다름'); months.push(m0); ups.add(s.vars.market); }
      else if (changed) wrong.push('예고 없이 시세가 바뀜');
      if (was.vars.order_next !== '없음') { if (day !== '일' || s.vars.order_good !== was.vars.order_next || s.vars.order_left !== T.goods[s.vars.order_good].order || s.vars.order_weeks !== (was.vars.feast_next ? look(N, was, 'lead_next_in') / 7 : 2) || s.vars.order_feast !== was.vars.feast_next) wrong.push('주문 예고와 다름'); orders.push(d); if (s.vars.order_feast) feasts.push([s.vars.order_feast, s.vars.order_weeks, s.vars.order_good]); }
      else if (ordered) wrong.push('예고 없이 주문이 바뀜');
    }
    const steady = months.every((m, i) => !i || m === months[i - 1] % 12 + 1), gap = orders.every((d, i) => !i || [14, 21].includes(d - orders[i - 1])), feast = feasts.map((x) => x[0]).join() === 'flower,water,harvest,wine,xmas,snow,flower' && feasts.every(([id, w, g]) => w >= 2 && (id === 'harvest' || g === { flower: '꿀', water: '식수', wine: '술', xmas: '우유', snow: '연료' }[id]));
    return [!wrong.length && steady && gap && months.length === 14 && feast && orders.length >= 26 && ups.size >= 4, wrong[0] || `대목 ${feasts.map((x) => x.join(' ')).join(' · ')} · 시세 ${months.join(' ')}월 끝 · 주문 ${orders.length}번 · 나온 시세 ${ups.size}가지`];
  });
  check('출하 — 파는 달의 시세로: 우유 40병(350cr)이 오른 달 430 · 내린 달 270 · 평소 350', () => {
    const g = [up('우유'), down('우유'), '평소 값'].map((market) => run({ milk: 40, milk_val: 350, market }, ['sell_milk']).credits);
    return [J(g) === J([430, 270, 350]), J(g)];
  });
  const order = { order_good: '우유', order_left: 45, order_weeks: 1, market: up('우유') };
  check('납품 — 주문 몫만 이달 시세로 나가고 나머지는 남는다 · 다 채우면 보너스 한 번', () => {
    const a = run({ ...order, milk: 60, milk_val: 480 }, ['deliver']), b = run({ ...order, milk: 60, milk_val: 480 }, ['deliver', 'sell_milk']), all = 480 + 60 * 2 + T.fame.bonus[0];
    const g = [a.credits, a.milk, a.milk_val, a.order_left, b.credits];
    return [J(g) === J([360 + 90 + 150, 15, 120, 0, all]), J(g)];
  });
  check('나눠 내기 — 모자라면 되는 만큼, 보너스는 다 찼을 때만', () => {
    const s1 = turn(Q, sunday(S, { ...order, credits: 0, milk: 30, milk_val: 240 }), { arm: ['deliver'] }).state, s2 = turn(Q, withVars(s1, { milk: 20, milk_val: 160 }), { arm: ['deliver'] }).state;
    const again = canDo(Q, withVars(s2, { milk: 9, milk_val: 72 }), 'deliver');
    const g = [s1.vars.credits, s1.vars.order_left, s2.vars.credits - s1.vars.credits, s2.vars.milk, !!again];
    return [J(g) === J([300, 15, 120 + 30 + 150, 5, false]), J(g)];
  });
  check('주문 품목을 그냥 출하해도 주문부터 채운다 · 다른 품목은 주문과 상관없다', () => {
    const a = run({ ...order, milk: 48, milk_val: 384 }, ['sell_milk']), b = run({ ...order, milk: 0, honey: 30, honey_val: 480, market: '평소 값' }, ['sell_honey']);
    const g = [a.credits, a.order_left, b.credits, b.order_left];
    return [J(g) === J([384 + 96 + 150, 0, 480, 45]), J(g)];
  });
  check('다섯 품목 · 어중간한 등급 값 — 납품하고 나머지를 팔아도 한꺼번에 판 돈과 같다', () => {
    const wrong = [];
    for (const [j, g] of Object.entries(GOODS)) for (const [n, v, left] of [[23, 401, 7], [7, 100, 22], [15, 333, 15], [1, 11, 5]]) {
      const base = { [g.v]: n, [g.val]: v, order_good: j, order_left: left, order_weeks: 2, market: down(j) };
      const a = run(base, [`sell_${g.v}`]), s = turn(Q, sunday(S, { credits: 0, ...base }), { arm: ['deliver'] }).state;
      const b = s.vars[g.v] ? turn(Q, s, { arm: [`sell_${g.v}`] }).state.vars : s.vars;
      if (a.credits !== b.credits || a.order_left !== b.order_left || b[g.val] !== 0) wrong.push(J([j, n, v, left, a.credits, b.credits, b[g.val]]));
    }
    return [!wrong.length, wrong[0] || '스무 가지'];
  });
  check('납품은 평일에도 된다 · 재고가 없거나 주문이 없으면 안 걸린다', () => {
    const can = (vars) => canDo(Q, fresh(Q, vars), 'deliver');
    const g = [can({ ...order, milk: 10, milk_val: 80 }), can({ ...order, milk: 0, honey: 10 }), can({ milk: 10 })];
    return [J(g) === J([true, false, false]), J(g)];
  });
  check('기한 — 일요일 밤까지 못 채우면 보너스 없이 새 주문으로 바뀐다', () => {
    const v = run({ ...order, milk: 10, milk_val: 80, order_next: '꿀' }, ['sleep']);
    return [v.order_good === '꿀' && v.order_left === T.goods.꿀.order && v.order_weeks === 2 && v.credits === 0 && v.milk === 10, J([v.order_good, v.order_left, v.order_weeks, v.milk])];
  });
  check('브램은 납품 주문이 걸린 술을 털어 가지 않는다 · 술을 산 값엔 이달 시세가 들어간다', () => {
    const ev = S.rules.randomEvents.table.find((e) => e.id === 'merchant'), { evaluate } = SC.require('expr');
    const val = (src, vars) => evaluate(src, engine.makeLookup(S, fresh(S, vars).vars), null), pay = ev.effects.find((e) => e.set === 'credits').expr;
    const g = [!!val(ev.when, { liquor: 5 }), !!val(ev.when, { liquor: 5, order_good: '술', order_left: 9 }), !!val(ev.when, { liquor: 5, order_good: '술', order_left: 0 }), val(pay, { credits: 0, liquor: 5, liquor_val: 120, market: up('술') })];
    return [J(g) === J([true, false, true, 120 + 30 + 30]), J(g)];
  });
  check('보이는 글 — 현황 · 상태창 · 패널에 시세와 주문이 있고, 소식은 예고가 있을 때만', () => {
    const { renderStatusHtml } = SC.require('render');
    const base = { market: up('꿀'), order_good: '술', order_left: 15, order_weeks: 2 }, now = fresh(Q, base), eve = sunday(S, { ...base, order_weeks: 1, order_next: '우유', market_next: down('술') });
    const prompt = (st) => String(engine.sendPhase(Q, st, { rng: seededRng('t', 1, 's') }).promptBlock), tab = (id, st) => screen(Q, st, id);
    const need = [
      [prompt(now), ['꿀 +4', '브램 머서의 잡화점 — 술 15병 남음, 다음 주 일요일까지 (다 채우면 +150cr)'], ['소식']],
      [prompt(eve), ['소식: 다음 달 시세', ' / 내일부터 새 납품 주문 — 우유 45병', '오늘까지'], []],
      [tab('market', now).replace(/\s+/g, ''), ['🍯꿀34262116▲4', '술15병남음', '이달우유+2·꿀+4', '술0/15'], ['📮']], [tab('market', eve), ['📮 다음 달 시세'], []], [tab('shop', now), ['술 15병 남음', '트럭은 일요일에 온다'], []],
      [tab(null, eve), ['납품 주문 술 15병, 오늘까지 — 창고에 0병', '이번 주 이자', '📮 다음 달 시세', '시세·주문'], []],
      [String(renderStatusHtml(Q, now)), ['시세', '우유 +2 · 꿀 +4', '술 15병 남음'], []],
      [prompt(fresh(Q)), ['납품 주문: 없음'], ['소식']], [prompt(fresh(Q, { ...base, order_left: 0 })), ['술 주문을 다 채웠다'], ['병 남음']],
    ];
    const wrong = need.flatMap(([t, yes, no], i) => [...yes.filter((w) => !t.includes(w)).map((w) => `${i} 없음 ${w}`), ...no.filter((w) => t.includes(w)).map((w) => `${i} 있음 ${w}`), ...(/undefined|NaN/.test(t) ? [`${i} 깨짐`] : [])]);
    return [!wrong.length, wrong.join(' / ') || tab('market', now).replace(/\s+/g, ' ').slice(0, 150)];
  });
  check('명성 — 주문을 다 채우면 +10(한 번), 나눠 내는 중엔 0 · 상급이나 특급이 나온 밤 +1', () => {
    const full = { ...order, milk: 60, milk_val: 480, fame: 0 }, wrong = [];
    for (let i = 0; i < 12; i++) { const v = turn(Q, fresh(Q, { a_cond: 100, a_mood: 90 }), { arm: ['sleep'] }).state.vars; if (v.fame !== (v.a_res === '상급' ? 1 : 0)) wrong.push(J([v.a_res, v.fame])); }
    const g = [run(full, ['deliver']).fame, run(full, ['deliver', 'sell_milk']).fame, run(full, ['sell_milk']).fame, run({ ...full, milk: 30, milk_val: 240 }, ['deliver']).fame];
    return [J(g) === J([10, 10, 10, 0]) && !wrong.length, J(g) + (wrong[0] || '')];
  });
  check('등급 — 문턱마다 이름과 보너스가 바뀐다 · 채운 순간의 등급으로 받는다', () => {
    const wrong = [];
    T.fame.at.forEach((x, k) => {
      const see = (fame) => { const s = fresh(Q, { ...order, fame }); return [look(Q, s, 'rank'), look(Q, s, 'rank_name'), look(Q, s, 'order_bonus')]; };
      if (J(see(x)) !== J([k, T.fame.names[k], T.fame.bonus[k]])) wrong.push(J(see(x)));
      if (k && look(Q, fresh(Q, { fame: x - 1 }), 'rank') !== k - 1) wrong.push(`${x - 1}`);
      if (k && look(Q, fresh(Q, { fame: T.fame.at[k - 1] }), 'rank_next') !== x - T.fame.at[k - 1]) wrong.push(`다음까지 ${k}`);
    });
    // 문턱 바로 앞에서 채우면 이번 보너스는 옛 등급, 다음부터 새 등급
    const v = run({ market: '평소 값', order_good: '우유', order_left: 45, order_weeks: 1, milk: 45, milk_val: 360, fame: T.fame.at[1] - 1 }, ['deliver']);
    return [!wrong.length && v.credits === 360 + T.fame.bonus[0] && look(Q, fresh(Q, { fame: v.fame }), 'rank') === 1 && look(Q, fresh(Q, { fame: 99999 }), 'rank_next') === 0, wrong[0] || T.fame.names.map((n, i) => `${n} ${T.fame.bonus[i]}`).join(' · ')];
  });
  check('승급 소식 — 오른 턴에 한 번만 온다', () => {
    const a = turn(N, fresh(N, { fame: T.fame.at[1] }), {}).state, b = turn(N, a, {}).state, has = (s) => J(s.meta.pendingNotifies || []).includes(T.fame.names[1]);
    return [has(a) && !has(b), (a.meta.pendingNotifies || []).find((x) => x.includes(T.fame.names[1]))];
  });
  check('보조는 시세와 주문을 못 바꾼다', () => {
    const v = turn(Q, fresh(Q, order), { changes: { market: down('우유'), order_left: 0, order_good: '술', order_next: '꿀', fame: 400 } }).state.vars;
    return [v.fame === 0 && v.market === order.market && v.order_left === 45 && v.order_good === '우유' && v.order_next === '없음', J([v.market, v.order_good, v.order_left])];
  });
  check('시세와 주문을 보고 품목을 바꾸는 12주 — 모의실험과 7% 안 (한 명 · 이틀 휴식 · 대화 없음)', () => {
    const runs = 40, weeks = 12, crop = Object.fromEntries(Object.entries(T.pair).map(([c, g]) => [g, c])), dishOf = (c) => DISHES.find(([, d]) => J(Object.keys(d.need)) === J([c]))[0]; let sum = 0;
    const menuFor = Object.fromEntries(Object.keys(GOODS).map((g) => [g, dishOf(crop[g])])), plotFor = Object.fromEntries(Object.keys(GOODS).map((g) => [g, crop[g] in CROPS ? crop[g] : '콩']));
    for (let r = 0; r < runs; r++) {
      let s = turn(N, fresh(N), {}).state;
      const act = (st, id, d) => { if (isInstant(N, id)) return engine.runInstant(N, st, id).state; const o = engine.sendPhase(N, engine.toggleAction(N, st, id).state, { rng: seededRng('tycoon', r * 1000 + d, id) }).state; return engine.outputPhase(N, o, {}, {}, { rng: seededRng('tycoon', r * 1000 + d, 'o') }).state; };
      const plan = (st, next) => {   // 모의실험의 flex와 같은 고르기 — 다음 주에 걸려 있을 시세와 주문으로
        const market = next && st.vars.market_next !== '—' ? st.vars.market_next : st.vars.market, good = next && st.vars.order_next !== '없음' ? st.vars.order_next : st.vars.order_good, left = next && st.vars.order_next !== '없음' ? 1 : st.vars.order_left;
        const m = MARKETS.find((x) => x.text === market), adj = (j) => (m?.up.includes(j) ? T.goods[j].swing : m?.down.includes(j) ? -T.goods[j].swing : 0);
        const value = (j) => { const G = T.goods[j], x = withVars(st, { a_job: j }), hi = look(N, x, 'a_hi') / 100, mid = look(N, x, 'a_mid') / 100, sp = look(N, x, 'a_skill') === 'S' ? T.skill.best / 100 : 0; return G.q * (hi * (sp * G.best + (1 - sp) * G.price[0]) + mid * G.price[1] + (1 - hi - mid) * G.price[2] + adj(j)) + (j === good && left > 0 ? T.fame.bonus[look(N, st, 'rank')] / T.order.every / 5 : 0); };
        const job = Object.keys(GOODS).sort((a, b) => value(b) - value(a))[0];
        return withVars(st, { a_job: job, ...menu(menuFor[job]), menu_3: EMPTY, menu_6: EMPTY, ...Object.fromEntries(PLOTS.map((k) => [k, plotFor[job]])) });   // 쉬는 날은 재료를 아낀다
      };
      s = plan(s, false);
      for (let d = 0; d < weeks * 7; d++) {
        s = withVars(s, { feed: 50, owed: 0, power: 100, credits: 0 });
        if (look(N, s, 'weekday') === '일') { for (const g of Object.values(GOODS)) if (s.vars[g.v] > 0) s = act(s, `sell_${g.v}`, d); sum += s.vars.credits; s = plan(s, true); }
        s = act(s, 'sleep', d);
      }
    }
    let sim = 0; for (let i = 0; i < 600; i++) sim += play(i * 7919 + 13, { weeks, rest: 2, care: false, buy: 'none', who: [WHO], menuFor, plotFor }).sold;
    const a = sum / runs, b = sim / 600;
    return [Math.abs(a / b - 1) < 0.07, `봇 ${Math.round(a)} · 모의실험 ${Math.round(b)}`];
  });
}

console.log('━━ 🌤️ 날씨 ━━');
{
  const Q = quiet(), K = T.sky, { EPOCH_KEY } = SC.require('time'), D7 = [1, 2, 3, 4, 5, 6, 7], full = { feed: 60, owed: 0, power: 100, a_cond: 60, a_mood: 50 };
  const sky = (v) => D7.map((k) => [v[`fw_${k}`], v[`ft_${k}`]]), night = (vars) => turn(Q, fresh(Q, { ...menu(), ...full, trip: EMPTY, a_rest: '0일', ...vars }), { arm: ['sleep'] }).state.vars;
  check('첫 주는 정해 둔 날씨 · 예보는 늘 맞는다 — 40주 동안 일요일에 본 그대로 월~일이 온다', () => {
    let s = fresh(Q), plan = sky(s.vars), wrong = [], all = [];
    if (J(plan) !== J(K.first) || J([s.vars.weather, s.vars.temp]) !== J(K.first[0])) wrong.push('첫 주');
    for (let d = 1; d < 280; d++) {
      s = turn(Q, withVars(s, full), { arm: ['sleep'] }).state; const i = d % 7, next = plan;
      if (i === 6) plan = sky(s.vars);
      if (J([s.vars.weather, s.vars.temp]) !== J(next[i])) wrong.push(`${d}일 ${s.vars.weather}${s.vars.temp}≠${next[i]}`);
      all.push([look(Q, s, 'month'), s.vars.weather, s.vars.temp]);
    }
    const snow = all.filter((x) => x[1] === '눈'), rain = all.filter((x) => x[1] === '비');
    return [!wrong.length && snow.length > 0 && snow.every((x) => x[2] <= K.snowAt) && rain.length > 25 && rain.length + snow.length < 105, wrong[0] || `비 ${rain.length}일 · 눈 ${snow.length}일 · 최고 ${Math.max(...all.map((x) => x[2]))}° · 최저 ${Math.min(...all.map((x) => x[2]))}°`];
  });
  check('⏩로 넘겨도 예보대로 — 같은 주를 🌙 여섯 번과 똑같이 정산한다', () => {
    const v = { ...menu(), ...full, a_cond: 100, trip: EMPTY, weather: '맑음', temp: 34, ...Object.fromEntries(D7.flatMap((k) => [[`fw_${k}`, '맑음'], [`ft_${k}`, 34]])) }, a = nights(Q, fresh(Q, v), 6).vars, b = turn(Q, fresh(Q, v), { ff: true }).state.vars;
    const g = (x) => [x.a_cond, x.a_sat, x.owed, x.temp]; return [J(g(a)) === J(g(b)) && a.owed === 6 * (2 * T.bill.water + T.bill.power + T.bill.heat[0]), J([g(a), g(b)])];
  });
  check('기온과 컨디션 — 여섯 구간 × 일 · 쉼 · 농장이 표대로, 숙소 3단계면 더위와 추위를 덜 탄다', () => {
    const wrong = [], mid = { 폭염: 33, 더움: 28, 포근함: 18, 선선함: 5, 추움: -9, 한파: -10 }, bear = (n, q) => (n < 0 ? Math.min(0, n + q * K.shield) : n);
    for (const b of K.bands) for (const q of [0, 3]) {
      const t = { temp: mid[b.name], upg_quarters: q, weather: '흐림' }, g = [night(t).a_cond, night({ ...t, a_job: '농장' }).a_cond, night({ ...t, a_down: 2 }).a_cond].map((x) => x - 60 - T.bed[q]);
      const want = [-T.goods.우유.tired + bear(b.work, q), T.farm.body + bear(b.work + b.farm, q), T.body.faintRest + bear(b.rest, q)];
      if (J(g) !== J(want)) wrong.push(`${b.name} 숙소${q} ${J(g)}≠${J(want)}`);
    }
    return [!wrong.length, wrong[0] || K.bands.map((b) => `${b.name} ${b.work}`).join(' · ')];
  });
  check('공과금 — 폭염엔 수도 두 배, 비 오면 0, 추우면 연료비 +5 · 한파 +10', () => {
    const use = (v) => { const a = night(v); return [a.acc_water, a.acc_power, a.acc_heat]; }, W = T.bill.water, P = T.bill.power, H = T.bill.heat, g = [use({ temp: 34 }), use({ weather: '비' }), use({ temp: 0 }), use({ temp: -12 }), use({ temp: 20 }), use({ temp: -12, upg_boiler: 2 })];
    return [J(g) === J([[2 * W, P, H[0]], [0, P, H[0]], [W, P, H[0] + 5], [W, P, H[0] + 10], [W, P, H[0]], [W, P, H[2] + 10]]), J(g)];
  });
  check('나들이와 날씨 — 맑으면 +2, 비 오면 야외는 절반(온천은 그대로), 더우면 물가 +3, 춥거나 눈 오면 온천 +3', () => {
    const m = (trip, weather, temp) => look(Q, fresh(Q, { trip, weather, temp, been_beach: true, been_hot_springs: true, been_riverside: true, been_overlook: true }), 'trip_mood');
    const g = [m('해변', '흐림', 20), m('해변', '맑음', 20), m('해변', '비', 20), m('해변', '맑음', 30), m('온천', '비', 20), m('온천', '눈', 0), m('온천', '흐림', 3), m('강변', '비', 30), m('언덕 전망대', '비', 20), m(EMPTY, '맑음', 30)];
    return [J(g) === J([6, 8, 3, 11, 5, 8, 8, 5, 0, 0]), J(g)];
  });
  check('예보 화면 — 이레가 다 나오고 지난 날은 흐리게, 폭염이 이틀 넘으면 할 일에 뜬다 · 현황에 기온과 몸', () => {
    const hot = Object.fromEntries([1, 2, 3].map((k) => [`ft_${k}`, 35])), s = sunday(S, hot), w = nights(Q, fresh(Q), 2), raw = (st) => SC.require('render').renderPanelTemplate(S, st, S.party.tabs.find((t) => t.id === 'sky').template);
    const a = screen(S, s, 'sky'), b = raw(w), p = String(engine.sendPhase(Q, withVars(w, { temp: 35 }), { rng: seededRng('t', 1, 's') }).promptBlock);
    const g = [a.includes('폭염 3일'), a.includes('35°'), (raw(s).match(/wx-hot/g) || []).length === 3, (b.match(/wx-past/g) || []).length === 2, (b.match(/wx-day/g) || []).length === 7, screen(S, s).includes('다음 주 폭염 3일'), screen(S, s, 'trip').includes('폭염 3일'), !screen(S, fresh(S)).includes('폭염'), p.includes('35°C(폭염)'), p.includes('무더위가 겹쳐'), !/undefined|NaN|\{/.test(a + b)];
    return [g.every(Boolean), J(g) + a.slice(0, 160)];
  });
  check('한여름 여덟 주 — 모의실험과 8% 안 (우유 · 늘 이틀 휴식 · 대화 없음)', () => {
    let sum = 0; const runs = 24;
    for (let r = 0; r < runs; r++) {
      const roll = (s, d) => engine.outputPhase(Q, engine.sendPhase(Q, engine.toggleAction(Q, withVars(s, { feed: 50, owed: 0, power: 100 }), 'sleep').state, { rng: seededRng('tycoon', r * 1000 + d, 'sun') }).state, {}, {}, { rng: seededRng('tycoon', d, 'o') }).state;
      let s = fresh(Q, { plot_3: '콩', trip: '언덕 전망대' }); s.vars[EPOCH_KEY] += 91 * 1440;   // 7월 2일 월요일
      for (let d = 0; d < 7; d++) s = roll(s, 900 + d);                                       // 첫 주(정해 둔 날씨)는 버린다
      s = withVars(s, { a_cond: 70, a_mood: 60, a_down: 0, milk: 0, milk_val: 0, been_overlook: false, bean: 4, beet: 2 });
      for (let d = 0; d < 56; d++) { if (look(Q, s, 'weekday') === '일') { sum += s.vars.milk_val; s = withVars(s, { milk: 0, milk_val: 0 }); } s = roll(s, d); }
    }
    let sim = 0; for (let i = 0; i < 400; i++) sim += play(i * 7919 + 13, { weeks: 8, rest: 2, care: false, buy: 'none', pick: '우유', plain: true, who: [WHO], plots: ['콩', '콩', '콩'], sky: 'summer' }).sold;
    const a = sum / runs, b = sim / 400; return [Math.abs(a / b - 1) < 0.08, `봇 ${Math.round(a)} · 모의실험 ${Math.round(b)}`];
  });
}

console.log('━━ 🌧️ 날씨의 철 — 장마 · 가뭄 · 폭우 · 폭설 ━━');
{
  const W = T.wx, Q = quiet(), { EPOCH_KEY } = SC.require('time'), KEEP = { feed: 60, owed: 0, power: 100, credits: 3000, a_cond: 60, a_mood: 50, interest_paid: true, trip: EMPTY }, A = PEOPLE[0].id;
  // fresh = 4월 2일 월요일(elapsed 1). 철은 날수로 적으니 상태에 바로 얹는다
  const RAINY = { wx_kind: '장마', wx_from: 1, wx_to: 14, wx_told: 1 }, PARCHED = { wx_kind: '가뭄', wx_from: 1, wx_to: 14, wx_told: 1 }, SNOWY = { snow_mon: 1, snow_kind: 2, weather: '눈', temp: -9 };
  const st = (v = {}, sch = Q) => fresh(sch, { ...menu(), ...KEEP, weather: '흐림', temp: 20, ...v }), night = (v, sch = Q) => turn(sch, st(v, sch), { arm: ['sleep'] }).state;
  const LIVE = (() => { const q = JSON.parse(J(S)); delete q.rules.randomEvents; return q; })(), live = (v) => st({ order_good: '우유', order_left: 45, order_weeks: 2, begun: true, ...v }, LIVE), said = (s, w) => J(s.meta.pendingNotifies || []).includes(w);
  const at = (y, m, d) => { const s = st(); s.vars[EPOCH_KEY] += (Date.UTC(y, m - 1, d) - Date.UTC(2187, 3, 2)) / 60000; return s; }, hards = (f) => LV.NAMES.map((n) => f(n));
  check('철 뽑기 — 그 달 첫 토요일 밤에 한 번, 숫자표의 몫대로. 시작은 월요일, 길이는 두세 주, 첫해 봄에는 가뭄이 없다', () => {
    const N = 160, wrong = [], roll = (y, m, d, want, more = {}) => {
      const s0 = withVars(at(y, m, d), more), days = look(Q, s0, 'elapsed'), out = []; if (look(Q, s0, 'weekday') !== '토') wrong.push(`${m}/${d} 토요일 아님`);
      for (let i = 0; i < N; i++) { const v = turn(Q, s0, { arm: ['sleep'] }).state.vars; if (v.wx_kind) { const w = (v.wx_from - days - 9) / 7, l = (v.wx_to - v.wx_from + 1) / 7; if (!Number.isInteger(w) || !Number.isInteger(l)) wrong.push('월요일 아님'); out.push([v.wx_kind, w, l]); } }
      const p = out.length / N, [kind, share, late] = want, ws = new Set(out.map((x) => x[1])), ls = new Set(out.map((x) => x[2]));
      if (Math.abs(p - share) > (share === 1 || share === 0 ? 0 : 0.13) || out.some((x) => x[0] !== kind) || (share && (Math.min(...ws) !== 0 || Math.max(...ws) !== late || J([...ls].sort()) !== '[2,3]'))) wrong.push(`${m}월 ${Math.round(p * 100)}% ${[...ws]} ${[...ls]}`);
      return Math.round(p * 100);
    };
    const g = [roll(2187, 4, 21, ['가뭄', 0, 3]), roll(2188, 4, 19, ['가뭄', W.dry.spring.p / 100, W.dry.late]), roll(2187, 6, 16, ['장마', 1, W.rain.late]), roll(2187, 8, 18, ['가뭄', W.dry.fall.first / 100, W.dry.late]), roll(2188, 8, 16, ['가뭄', W.dry.fall.p / 100, W.dry.late]), roll(2188, 8, 16, ['가뭄', 0, 3], { wx_dry: 2188 }), roll(2187, 6, 16, ['장마', 0, 2], { wx_step: 2187 * 4 + 2 }), roll(2187, 6, 9, ['장마', 0, 2])];
    let two = 0; const dec = withVars(at(2187, 12, 1), {}), e = look(Q, dec, 'elapsed'); for (let i = 0; i < N; i++) { const v = turn(Q, dec, { arm: ['sleep'] }).state.vars, w = (v.snow_w1 - e - 2) / 7; if (!Number.isInteger(w) || w < 0 || w > W.snow.late) wrong.push('첫 폭설 ' + w); if (v.snow_w2) { two++; const x = (v.snow_w2 - v.snow_w1) / 7; if (x < W.snow.gap[0] || x > W.snow.gap[1]) wrong.push('둘째 ' + x); } }
    return [!wrong.length && Math.abs(two / N - W.snow.again / 100) < 0.13, wrong.slice(0, 3).join(' ') || `${g.join(' · ')}% · 폭설 두 번 ${Math.round(100 * two / N)}%`];
  });
  check('세 해를 살며 — 예보와 어긋나지 않고, 한 주 전에 알고, 일요일은 늘 열려 있고, 해마다 장마가 한 번 온다', () => {
    let s = st(), plan = null, was = '', soonAt = -99; const wrong = [], start = [], count = { 폭우: 0, 폭설: 0 };
    for (let d = 0; d < 365 * 3; d++) {
      s = turn(Q, withVars(s, KEEP), { arm: ['sleep'] }).state; const L = (k) => look(Q, s, k), v = s.vars, wd = L('dow'), on = L('wx_on'), e = L('elapsed');
      if (plan && wd) { const [w, t] = plan.days[wd - 1]; if (w !== v.weather || t !== v.temp || (plan.storm === wd) !== v.storm_on || (plan.a > 0 && wd >= plan.a && wd <= plan.z) !== !!L('snow_on')) wrong.push(`${e}일 예보와 다름`); }
      if (!wd) plan = { days: [1, 2, 3, 4, 5, 6, 7].map((k) => [v[`fw_${k}`], v[`ft_${k}`]]), storm: v.wx_storm, a: L('snow_a'), z: L('snow_z') };
      if (v.storm_on) { count.폭우++; if (v.weather !== '비' || wd < 2 || wd > 5) wrong.push(`폭우 ${wd}`); } if (L('snow_on')) { count.폭설++; if (v.weather !== '눈' || v.temp > W.snow.temp || wd < 1 || wd > 4) wrong.push(`폭설 ${wd}`); }
      if (!wd && (v.storm_on || L('snow_shut'))) wrong.push('막힌 일요일'); if (L('wx_soon') && soonAt < e - 9) soonAt = e;
      if (on && on !== was) { start.push([on, L('month'), L('year')]); if (e - soonAt !== 8) wrong.push(`예고 ${e - soonAt}일 전`); if (wd !== 1) wrong.push('월요일 시작 아님'); if (v.weather !== (on === '장마' ? '비' : '맑음')) wrong.push(`${on} 첫날 ${v.weather}`); }
      if (was && !on && v.weather !== (was === '장마' ? '맑음' : '비')) wrong.push(`${was} 끝 ${v.weather}`);
      was = on;
    }
    const rains = start.filter((x) => x[0] === '장마');
    return [!wrong.length && rains.length === 3 && new Set(rains.map((x) => x[2])).size === 3 && rains.every((x) => x[1] === 6 || x[1] === 7) && count.폭설 >= 9 && count.폭우 >= 3, wrong.slice(0, 4).join(' ') || J([start.map((x) => x.slice(0, 2).join('')), count])];
  });
  check('장마 — 비 오는 밤 기분이 깎이고 낮은 1~3구획의 토요일 수확이 하나씩 준다. 채비하면 안 깎인다. 평화는 그대로, 지옥은 두 배', () => {
    const wet = (difficulty, more = {}) => { const base = night({ difficulty, weather: '비' }).vars.a_mood, v = night({ difficulty, weather: '비', ...RAINY, ...more }).vars; return v.a_mood - base; }, crop = (difficulty, more = {}) => look(Q, st({ difficulty, upg_field: 1, ...RAINY, ...more }), 'plot_got');
    const g = [hards((n) => wet(n)), hards((n) => wet(n, { wx_ready: true })), wet('보통', { weather: '흐림', a_mood: 50 }) >= -1, hards((n) => crop(n)), hards((n) => crop(n, { upg_field: 0 })), night({ ...RAINY, weather: '비' }).vars.acc_water];
    const all = hards((difficulty) => { const z = st({ difficulty, upg_field: 3, plot_1: '콩', plot_2: '콩', plot_3: '콩', plot_4: '채소', plot_5: '채소', plot_6: '채소', ...RAINY }); return [look(Q, z, 'bean_got'), look(Q, z, 'veg_got')]; });
    return [J(g) === J([[0, -3, -3, -6], [0, 0, 0, 0], true, [3, 2, 2, 1], [2, 1, 1, 1], 0]) && J(all) === J([[12, 12], [9, 12], [9, 12], [6, 12]]), J([g, all])];
  });
  check('장마 채비 — 예고된 일요일부터, 한 철에 한 번, 정산서에 적힌다. 평화에는 없다', () => {
    const soon = { wx_kind: '장마', wx_from: 9, wx_to: 22, b_in: true }, s = st(soon), r = engine.runInstant(Q, s, 'wx_prep'), can = (v) => canDo(Q, st(v), 'wx_prep');
    const g = [s.vars.credits - r.state.vars.credits, r.state.vars.wk_etc - s.vars.wk_etc, r.state.vars.wx_ready, canDo(Q, r.state, 'wx_prep'), can({ ...soon, difficulty: '평화' }), can({ ...soon, wx_from: 15 }), can({ ...soon, credits: 40 }), can(RAINY), can(PARCHED)];
    return [J(g) === J([50, -50, true, false, false, false, false, true, false]), J(g)];
  });
  check('가뭄 — 수도비가 배로 나오고 수확이 절반, 식수 시세 +1. 물을 대면 수확을 지킨다(식수로 · 급수차로)', () => {
    const bill = hards((difficulty) => night({ difficulty, ...PARCHED }).vars.acc_water / night({ difficulty }).vars.acc_water), crop = hards((difficulty) => look(Q, st({ difficulty, upg_field: 1, ...PARCHED }), 'plot_got'));
    const s = st({ ...PARCHED, upg_field: 1, water: 40, water_val: 120 }), adj = look(Q, s, 'water_adj') - look(Q, st(), 'water_adj'), a = engine.runInstant(Q, s, 'wx_pour').state, b = engine.runInstant(Q, s, 'wx_truck').state, dry = engine.runInstant(Q, withVars(s, { water: 3, water_val: 9 }), 'wx_pour').done;
    const harvest = (x) => { const z = nights(Q, x, 6).vars; return z.bean + z.beet + z.veg; }, calm = harvest(withVars(st({ upg_field: 1 }), {})), g = [[a.vars.water, a.vars.water_val, look(Q, a, 'plot_got')], [s.vars.credits - b.vars.credits, look(Q, b, 'plot_got')], !!dry, calm - harvest(s), calm - harvest(a), nights(Q, a, 6).vars.wx_wet];
    return [J(bill) === J([1, 2, 2, 3]) && J(crop) === J([3, 1, 1, 1]) && adj === 1 && J(g) === J([[32, 96, 3], [40, 3], false, 8, 0, false]), J([bill, crop, adj, g])];
  });
  check('폭우 — 단단히 해 두면 피해가 없다. 야외 나들이와 데이트만 막히고 지붕 있는 곳은 간다', () => {
    const v = { fw_2: '비', ft_2: 15, wx_storm: 2, feed: 20, power: 60 }, hit = (difficulty, more = {}) => { const s = turn(LIVE, live({ ...v, difficulty, ...more }), { arm: ['sleep'] }).state, calm = turn(LIVE, live({ ...v, difficulty, wx_storm: 0 }), { arm: ['sleep'] }).state; return [s.vars.feed - calm.vars.feed, s.vars.power - calm.vars.power]; };
    const prep = engine.runInstant(LIVE, live(v), 'storm_prep'), day = turn(LIVE, live(v), { arm: ['sleep'] }).state, next = turn(LIVE, day, { arm: ['sleep'] }).state, trip = (to) => look(LIVE, withVars(day, { trip: to }), 'trip_mood');
    const why = (to) => look(LIVE, withVars(day, { a_bond: 3, a_rest: '3일', date_who: PEOPLE[0].name, date_at: to, town_life: 5, town_leisure: 5, over: false }), 'date_why');
    const g = [hards((n) => hit(n)), hit('보통', { storm_ready: true }), prep.done && prep.state.vars.storm_ready, canDo(LIVE, day, 'storm_prep'), said(day, '폭우가 쏟아져'), look(LIVE, day, 'sky_name'), next.vars.storm_on, said(next, '폭우'), trip('언덕 전망대'), trip('온천') > 0];
    return [J(g) === J([[[0, 0], [-4, -15], [-4, -15], [-8, -30]], [0, 0], true, false, true, '폭우', false, false, 0, true]) && why('언덕 전망대').startsWith('폭우') && !why('식당가').startsWith('폭우'), J([g, why('언덕 전망대'), why('식당가')])];
  });
  check('폭설 — 첫날 아침 택배까지는 오고, 길이 열리면 한꺼번에 온다. 길을 내면 이튿날부터 다닌다. 갇힌 밤은 기분 +2', () => {
    const s0 = live({ ...SNOWY, way_feed: 5, way_pudding: 1, trip: '언덕 전망대', fw_2: '눈', ft_2: -9, fw_3: '눈', ft_3: -9, fw_4: '눈', ft_4: -9, fw_5: '맑음', ft_5: 0 }), step = (s) => turn(LIVE, s, { arm: ['sleep'] }).state;
    const first = turn(LIVE, s0, {}).state, asked = !!first.meta.pendingChoice, walk = [first]; for (let i = 0; i < 4; i++) walk.push(step(walk[i])); const got = walk.map((s) => [look(LIVE, s, 'weekday'), !!look(LIVE, s, 'snow_shut'), s.vars.it_pudding, s.vars.way_feed]);
    const dug = pickN2(LIVE, first, 1), d2 = step(dug), mood = night({ ...SNOWY }).vars.a_mood - night({ weather: '눈', temp: -9 }).vars.a_mood, sunday2 = night({ time_epoch: st().vars[EPOCH_KEY] - 1440, snow_mon: 1, snow_kind: 2, way_feed: 5 }).vars.way_feed;
    const g = [asked, got.map((x) => x[1]), got.map((x) => x[2]), got.map((x) => x[3]), first.vars.a_cond - dug.vars.a_cond, !!look(LIVE, dug, 'snow_shut'), !!look(LIVE, d2, 'snow_shut'), d2.vars.it_pudding, mood, sunday2, look(LIVE, first, 'trip_mood'), look(LIVE, first, 'date_why') !== '', look(Q, st(SNOWY), 'fuel_adj') - look(Q, st(), 'fuel_adj'), hards((difficulty) => night({ difficulty, ...SNOWY }).vars.acc_heat - night({ difficulty, weather: '눈', temp: -9 }).vars.acc_heat)];
    return [J(g) === J([true, [true, true, true, true, false], [0, 0, 0, 0, 1], [5, 5, 5, 5, 0], W.snow.dig, true, false, 1, W.snow.cozy, 0, 0, true, 1, [0, 5, 5, 10]]), J(g)];
  });
  check('철이 들고 나는 날 — 한 번씩만 알리고, 식구마다의 모습은 그날 있는 사람 것만 간다', () => {
    const say = (v) => { const a = turn(LIVE, live(v), {}).state, b = turn(LIVE, a, {}).state; return [J(a.meta.pendingNotifies), J(b.meta.pendingNotifies || []), String(engine.sendPhase(LIVE, a, { rng: seededRng('t', 1, 's') }).promptBlock)]; };
    const r = say({ ...RAINY, wx_told: 0 }), d = say({ ...PARCHED, wx_told: 0 }), out = say({ ...RAINY, wx_from: -13, wx_to: 0, wx_told: 1, weather: '맑음' }), rain2 = say({ ...PARCHED, wx_from: -13, wx_to: 0, wx_told: 1, weather: '비' }), later = String(engine.sendPhase(LIVE, live({ ...RAINY, time_epoch: st().vars[EPOCH_KEY] + 7 * 1440 }), { rng: seededRng('t', 1, 's') }).promptBlock);
    const g = [r[0].includes('장마가 시작'), !r[1].includes('장마'), r[2].includes(PEOPLE[0].wx.rain), !r[2].includes(PEOPLE[1].wx.rain), r[2].includes('철과 큰 날씨: 장마'), d[0].includes('가뭄이 들었다'), out[0].includes('장마가 걷혔다'), !out[1].includes('장마'), rain2[0].includes('단비'), later.includes('장마 2주째'), !later.includes(PEOPLE[0].wx.rain)];
    const miss = PEOPLE.filter((p) => !p.wx || ['rain', 'dry', 'snow'].some((k) => !p.wx[k] || p.wx[k].length > 80 || !p.wx[k].startsWith(p.name) || /["{}\\]/.test(p.wx[k]))).map((p) => p.name);
    return [g.every(Boolean) && !miss.length, J([g, miss])];
  });
  check('화면 — 예보 맨 위의 띠와 채비 단추는 그럴 때만, 할 일과 달력에도 뜬다. 깨진 글이 없다', () => {
    const sun = sunday(LIVE, { credits: 900, interest_paid: true }), e = look(LIVE, sun, 'elapsed'), show = (v) => { const s = withVars(sun, v); return [screen(LIVE, s), screen(LIVE, s, 'sky'), screen(LIVE, s, 'mail'), look(LIVE, s, 'sky_week')]; };
    const calm = show({}), rain = show({ wx_kind: '장마', wx_from: e + 8, wx_to: e + 21 }), dry = show({ wx_kind: '가뭄', wx_from: e - 6, wx_to: e + 14 }), storm = show({ fw_3: '비', wx_storm: 3 }), snow = show({ snow_mon: e + 1, snow_kind: 3, fw_2: '눈', ft_2: -9, fw_3: '눈', ft_3: -9, fw_4: '눈', ft_4: -9 }), peace = show({ difficulty: '평화', wx_kind: '장마', wx_from: e + 8, wx_to: e + 21, fw_3: '비', wx_storm: 3 });
    const g = [!/채비|폭우|급수차/.test(calm[0] + calm[1]), rain[0].includes('8일 뒤부터 장마'), rain[1].includes('8일 뒤 월요일부터 장마 — 2주쯤') && rain[1].includes('장마 채비'), dry[1].includes('가뭄 1주째') && !dry[1].includes('급수차'), storm[0].includes('수요일 폭우') && storm[1].includes('⛈️') && storm[1].includes('폭우 채비') && storm[3].startsWith('수요일 폭우'), snow[0].includes('화요일부터 폭설') && snow[1].includes('🌨️') && snow[3].startsWith('화요일부터 폭설'), peace[1].includes('장마') && !peace[1].includes('채비') && !peace[0].includes('단단히')];
    const all = [calm, rain, dry, storm, snow, peace].flat().join(' '), junk = /undefined|NaN|[{}]/.exec(all);
    return [g.every(Boolean) && !junk, J([g, junk && all.slice(Math.max(0, junk.index - 60), junk.index + 40)])];
  });
  function pickN2(bot, s0, n) { const s = JSON.parse(J(s0)); s.meta.pendingChoicePick = n - 1; return turn(bot, s, {}).state; }
}

console.log('━━ 🏘️ 밀브룩 ━━');
{
  const Q = quiet(), D = quiet(TWO), party = SC.require('party'), { mapView } = SC.require('map'), vn = SC.require('vn');
  const allUp = Object.fromEntries(ZONES.map((z) => [z.v, z.top])), sat = (sch, vars) => withVars(nights(quiet(sch), fresh(quiet(sch), menu()), 5), vars);
  const tick = (sch, st) => turn(sch, st, { arm: ['sleep'] }).state;
  check('장소 표 — 숫자표 · 소개 · 지도 · 장소 변수의 이름이 같고, 그림 낱말이 안 겹친다', () => {
    const inNumbers = Object.values(T.places).flat(2), inMap = [...[...S.map.places, ...S.map.sheets[0].places].map((p) => p.name), ...S.map.sheets[1].zones.map((z) => z.label)], en = S.vars.find((v) => v.id === 'location').enum;
    const diff = [...inNumbers.filter((n) => !TOWN.PLACES[n]), ...Object.keys(TOWN.PLACES).filter((n) => !inNumbers.includes(n)), ...en.filter((n) => !inMap.includes(n)), ...inMap.filter((n) => !en.includes(n))];
    const w = TOWN.LIST.map((p) => p.w), lore = require('./lore').map((l) => l.content).join('\n'), untold = inNumbers.filter((n) => !lore.includes(`- ${n}:`));
    return [!diff.length && !untold.length && en.length === 47 && new Set(w).size === 26 && !w.some((x) => Object.values(LOCATION_BG).includes(x)), J([diff, untold, en.length])];
  });
  check('노선도 — 모든 장소가 노선에 있고, 밀브룩은 줄 끝으로만 넓어지고, 소개가 뜨는 오른쪽 위는 비어 있다', () => {
    const lvOf = Object.fromEntries(TOWN.LIST.map((p) => [p.name, p.lv])), bad = [], sheets = [S.map, S.map.sheets[0]];
    for (const m of sheets) {
      const on = new Set(m.routes.flatMap((r) => r.path)), spot = new Set();
      for (const p of m.places) { if (!on.has(p.name)) bad.push(`${p.name} 노선 밖`); if (p.x > 72 && p.y < 45) bad.push(`${p.name} 소개 자리`); const k = `${p.x},${p.y}`; if (spot.has(k)) bad.push(`${p.name} 겹침`); spot.add(k); }
      for (const n of on) if (![...m.places.map((p) => p.name), ...(m.exits || []).map((e) => e.label)].includes(n)) bad.push(`${n} 없는 곳`);
    }
    for (const r of TOWN.TOWN_ROUTES.filter((x) => x.label)) { const lv = r.path.slice(1).map((n) => lvOf[n]); if (lv.some((x, i) => i && x < lv[i - 1])) bad.push(`${r.label} ${lv}`); }
    return [!bad.length, bad.join(' / ') || `${sheets.map((m) => m.places.length).join(' + ')}곳`];
  });
  check('투자 — 구역마다 숫자표대로 돈이 나가고, 일요일만, 끝 단계에서 멈춘다', () => {
    const wrong = [];
    for (const z of ZONES) for (let lv = 0; lv <= z.top; lv++) {
      const s = sunday(S, { credits: 5000, [z.v]: lv }), r = party.applyUpgrade(S, s, z.v), up = r.ok && Object.assign({}, s.vars, r.changes);
      if (lv === z.top ? r.ok : !r.ok || r.changes.credits !== 5000 - T.cost[z.key][lv] || look(S, { vars: up }, `${z.v}_pay`) !== T.town[z.key][lv + 1] || !T.places[z.key][lv + 1].every((n) => r.deed.includes(n))) wrong.push(`${z.key} ${lv} ${J(r)}`);
    }
    const mon = party.applyUpgrade(S, fresh(S, { credits: 5000 }), 'town_nature'), poor = party.applyUpgrade(S, sunday(S, { credits: 249 }), 'town_nature');
    return [!wrong.length && !mon.ok && !poor.ok, wrong[0] || party.applyUpgrade(S, sunday(S, { credits: 5000 }), 'town_life').deed];
  });
  check('수익 — 토요일 밤에 한 번. 다 올리면 565cr · 🌙 여섯 번과 ⏩ 한 번이 같다', () => {
    const inc = (st) => tick(Q, st).vars.credits - st.vars.credits, s = sat(S, allUp), fri = withVars(nights(Q, fresh(Q, menu()), 4), allUp), sun = sunday(S, { ...allUp, debt: 0 });
    const start = fresh(Q, { ...menu(), ...allUp, a_cond: 100 }), a = nights(Q, start, 6).vars, b = turn(Q, start, { ff: true }), line = String(b.send.promptBlock).split('\n').find((l) => l.startsWith('[토]')) || String(b.send.promptBlock);
    return [J([inc(s), inc(fri), inc(sun)]) === J([565, 0, 0]) && a.credits === 1165 && b.state.vars.credits === 1165 && a.a_mood === b.state.vars.a_mood, J([inc(s), inc(fri), inc(sun), a.credits, b.state.vars.credits, a.a_mood, b.state.vars.a_mood])];
  });
  check('문 여는 날 — 올린 단계마다 그날 여는 곳의 모습이 [한 일]에 실린다. 스물네 곳에 다 있고, 숫자나 식구 이름은 없다', () => {
    const wrong = [];
    for (const z of ZONES) for (let lv = 0; lv < z.top; lv++) { const r = party.applyUpgrade(S, sunday(S, { credits: 9000, [z.v]: lv }), z.v), opens = T.places[z.key][lv + 1]; if (!r.ok || !(opens.length ? opens.every((n) => r.deed.includes(`${n} — ${TOWN.PLACES[n].open}`)) : r.deed.includes('놀이공원의 밤')) || /[{}]|undefined/.test(r.deed)) wrong.push(`${z.key} ${lv + 1}`); }
    const lines = TOWN.LIST.filter((p) => p.lv).map((p) => p.open), junk = lines.filter((t) => !t || t.length > 90 || /[\d"{}\\]|아이들|어린이|소년|소녀/.test(t) || PEOPLE.some((p) => t.includes(p.name))), extra = TOWN.LIST.filter((p) => !p.lv && p.open).map((p) => p.name);
    return [!wrong.length && lines.length === 24 && new Set(lines).size === 24 && !junk.length && !extra.length, J([wrong, junk, extra])];
  });
  check('문 연 첫 주 — 일요일에 연 곳은 다음 토요일까지 나들이 기분 +3. 하던 판에는 다음 토요일 밤부터 센다', () => {
    const s = sunday(S, { credits: 9000, interest_paid: true, free_weeks: 0, feed: 90, trip: '호수 공원', been_lake: true }), up = withVars(s, party.applyUpgrade(S, s, 'town_nature').changes), L = (st, k) => look(Q, st, k), days = [];
    let w = up; for (let i = 0; i < 8; i++) { days.push(!!L(w, 'trip_fresh')); w = turn(Q, w, { arm: ['sleep'] }).state; }
    const calm = { weather: '흐림', temp: 20, trip: '호수 공원', been_lake: true, town_nature: 1 }, mood = (v) => L(fresh(Q, { ...calm, ...v }), 'trip_mood'), start = turn(S, arrive(S), {}).state.vars;
    const g = [s.vars.town_nature_old, L(up, 'town_new'), days, mood({ town_nature_old: 0 }) - mood({ town_nature_old: 1 }), mood({ town_nature_old: -1 }) - mood({ town_nature_old: 1 }), w.vars.open_trips >= 1, start.town_nature_old, L(fresh(Q, { town_nature: 2, town_nature_old: 1, town_life: 2, town_life_old: 0 }), 'town_new'), L(fresh(Q, { town_nature: 3 }), 'town_new')];
    return [J(g) === J([0, '호수 공원', [true, true, true, true, true, true, true, false], T.trip.fresh, 0, true, 0, '숲속 산책로 · 농산물 시장 · 광장 · 주택가 · 식당가', '']), J(g)];
  });
  const restDay = (sch, vars) => withVars(nights(quiet(sch), fresh(quiet(sch), menu()), 2), { ...menu(), a_cond: 100, a_mood: 50, a_care: 0, ...vars });   // 수요일 — 이틀 쉬는 사람은 쉰다
  check('나들이 — 쉬는 사람만 기분이 장소 값만큼 더 오르고, 처음 간 날만 +4 더 · 비우면 0 · 일하면 0', () => {
    const base = tick(Q, restDay(S, { trip: EMPTY })).vars.a_mood, wrong = [], got = (vars) => tick(Q, restDay(S, { ...allUp, ...vars })).vars;
    for (const p of TRIPS) {
      const want = p.name === '놀이공원' ? T.trip.mood[p.name] + T.trip.night : T.trip.mood[p.name], a = got({ trip: p.name }), b = got({ trip: p.name, [p.been]: true });
      if (a.a_mood !== base + want + T.trip.first || b.a_mood !== base + want || a[p.been] !== true || a.went !== p.name) wrong.push(`${p.name} ${a.a_mood - base} ${b.a_mood - base}`);
    }
    const early = got({ town_leisure: 4, trip: '놀이공원', been_amusement_park: true }).a_mood - base, work = got({ a_rest: '0일', trip: '해변' }), idle = got({ a_rest: '0일', trip: EMPTY });
    return [!wrong.length && early === 8 && work.a_mood === idle.a_mood && work.went === '—' && work.been_beach === false, wrong[0] || `쉬기만 +${base - 50} · 해변 +${T.trip.mood.해변}(처음 +${T.trip.first})`];
  });
  check('둘이 같은 날 쉬면 둘 다 처음 덤을 받고, 다음엔 둘 다 안 받는다', () => {
    const s = restDay(TWO, { b_in: true, b_mood: 50, feed: 40, water: 40, trip: '언덕 전망대', been_overlook: false }), a = tick(D, s).vars, b = tick(D, withVars(s, { been_overlook: true })).vars;
    return [a.a_mood === a.b_mood && a.a_mood - b.a_mood === T.trip.first && b.a_mood === b.b_mood, J([a.a_mood, a.b_mood, b.a_mood, b.b_mood])];
  });
  check('채팅에서 들른 것은 나들이로 안 센다', () => { const s = turn(Q, fresh(Q, { town_nature: 1 }), { changes: { location: '호수 공원' } }).state; return [s.vars.location === '호수 공원' && s.vars.been_lake === false && s.vars.a_mood === T.start.mood, s.vars.location]; });
  check('안 열린 곳 — 보조 · 나들이 고르기 · 현황 · 지도 어디로도 못 간다. 단계가 오르면 네 곳에서 같이 열린다', () => {
    const wrong = [];
    for (const lv of [0, 1, 2, 3, 4, 5]) {
      const v = Object.fromEntries(ZONES.map((z) => [z.v, lv])), st = fresh(Q, v), p = J(engine.buildAuxPrompt(S, st, '걸었다.', '가자', '')), opts = (p.match(/location[^\n]*?하나로만: ([^—]*?) —/) || [])[1]?.split(' | ') || [];
      const open = String(look(S, st, 'open_places')).split(' · '), pins = mapView(S, st, engine.makeLookup, { sheet: 'millbrook' }).places.filter((x) => x.state !== 'hidden').map((x) => x.name);
      for (const q of TOWN.LIST) {
        const want = lv >= q.lv, trip = TRIPS.some((t) => t.name === q.name), g = [opts.includes(q.name), open.includes(q.name), pins.includes(q.name), turn(Q, st, { changes: { location: q.name } }).state.vars.location === q.name, ...(trip ? [party.applyPartyPick(S, st, 'trip', q.name).ok] : [])];
        if (g.some((x) => x !== want)) wrong.push(`Lv${lv} ${q.name} ${J(g)}`);
      }
    }
    return [!wrong.length, wrong[0] || '26곳 × 여섯 단계'];
  });
  check('마을 모습 — 단계 합 7 · 14에서 바뀌고, 소식은 한 번 · 전망대와 중심가 그림이 따라 바뀐다', () => {
    const N = JSON.parse(J(S)); delete N.rules.randomEvents;
    const at = (n) => { const v = {}; let left = n; for (const z of ZONES) { v[z.v] = Math.min(5, left); left -= v[z.v]; } return fresh(N, { ...v, location: '언덕 전망대' }); };
    const word = (st) => vn.stateScene(N, vn.vnConfig(N), st, { makeLookup: engine.makeLookup, mapView }).words.place;
    const g = [0, 6, 7, 13, 14, 20].map((n) => [look(N, at(n), 'town_name'), word(at(n))].join(' ')), a = turn(N, at(7), {}).state, b = turn(N, a, {}).state, has = (s) => J(s.meta.pendingNotifies || []).includes('밀브룩이 달라졌다');
    return [J(g) === J(['초기 overlook', '초기 overlook', '중기 overlook_mid', '중기 overlook_mid', '후기 overlook_late', '후기 overlook_late']) && has(a) && !has(b), J(g)];
  });
  check('마을 배경 — 맑은 낮 한 장만 있어도 언제나 그 그림, 하나도 없으면 무늬 바탕(다른 곳 그림이 안 뜬다)', () => {
    const cfg = vn.vnConfig(S), bg = (vars, names) => vn.pickBg(vn.bgCandidates(cfg.bg.pattern, vn.stateScene(S, cfg, fresh(S, vars), { makeLookup: engine.makeLookup, mapView }).words, cfg.bg.fallback), assetsMod.assetNameSet(names));
    const wrong = [], only = [...BG_NAMES, ...TOWN_WORDS.map((w) => `bg.${w}.day.clear`)];
    for (const p of TOWN.LIST) for (const weather of Object.keys(WEATHER_BG)) { const v = { ...allUp, town_nature: p.lv, town_leisure: p.lv, town_life: p.lv, town_industry: p.lv, location: p.name, weather }; if (!String(bg(v, only)).startsWith(`bg.${p.w}`) || bg(v, BG_NAMES) !== null) wrong.push(p.name + weather); }
    return [!wrong.length && bg({ location: '하역장', weather: '비' }, only) === 'bg.dock.day.rain', wrong[0] || `${TOWN_WORDS.length}가지`];
  });
  check('화면 글 — 밀브룩 · 나들이 앱 · 상태창 · 현황에 값이 다 차고, 끝까지 올려도 안 깨진다', () => {
    const { renderStatusHtml } = SC.require('render'), wrong = [];
    for (const lv of [0, 2, 5]) {
      const s = withVars(sunday(S), { ...Object.fromEntries(ZONES.map((z) => [z.v, lv])), credits: 9000 }), text = [screen(S, s), screen(S, s, 'town'), screen(S, s, 'trip'), String(renderStatusHtml(S, s)).replace(/<style[\s\S]*?<\/style>/g, ''), String(engine.sendPhase(quiet(), s, { rng: seededRng('t', 1, 's') }).promptBlock).replace(/\{name\}/g, '')];   // {name} = 그림 태그 꼴의 글
      const need = [['밀브룩에 투자할 수 있다', '나들이'], [lv === 5 ? '다 지었다' : '다음엔', '매주'], ['언덕 전망대', '기분 +'], ['마을 모습', '마을 수익'], ['갈 수 있는 곳 언덕 전망대 · 마을 중심가', '[마을]']];
      if (lv === 5) need[0].shift();
      text.forEach((t, i) => { for (const w of need[i]) if (!t.includes(w)) wrong.push(`Lv${lv} ${i} 없음 ${w}`); if (/undefined|NaN|\{[a-z_]+\}|999999/.test(t)) wrong.push(`Lv${lv} ${i} 깨짐 ${(t.match(/.{20}(undefined|NaN|\{[a-z_]+\}|999999).{20}/) || [])[0]}`); });
    }
    return [!wrong.length, wrong.slice(0, 3).join(' / ') || screen(S, sunday(S, { town_nature: 1 }), 'town').slice(0, 220)];
  });
  check('하던 판에 새 봇을 덮어도 이어진다 — 구역 0, 나들이는 전망대', () => {
    const old = turn(Q, fresh(Q, { credits: 4321 }), { arm: ['sleep'] }).state; for (const k of [...ZONES.map((z) => z.v), 'trip', 'went', ...TRIPS.map((p) => p.been)]) delete old.vars[k];
    const s = turn(Q, old, {}).state; return [s.vars.credits === 4321 && s.vars.town_nature === 0 && s.vars.trip === '언덕 전망대' && look(Q, s, 'town_income') === 0, J([s.vars.credits, s.vars.trip])];
  });
  check('자연 · 휴양을 다 연 10주 — 모의실험과 6% 안 (우유 · 이틀 휴식 · 대화 없음 · 매주 갈 곳을 고른다)', () => {
    let sum = 0; const runs = 24, up = { town_nature: 5, town_leisure: 5 }, worth = (s, p) => T.trip.mood[p.name] + (p.name === '놀이공원' ? T.trip.night : 0) + (s.vars[p.been] ? 0 : T.trip.first);
    const plan = (s) => withVars(s, { trip: [...TRIPS].sort((a, b) => worth(s, b) - worth(s, a))[0].name });
    for (let r = 0; r < runs; r++) {
      let s = plan(fresh(Q, { ...up, plot_3: '콩' }));
      for (let d = 0; d < 70; d++) {
        const sun = look(Q, s, 'weekday') === '일'; if (sun) { sum += s.vars.milk_val; s = plan(s); }
        s = engine.sendPhase(Q, engine.toggleAction(Q, withVars(s, { feed: 50, owed: 0, power: 100, ...(sun ? { milk: 0, milk_val: 0 } : {}) }), 'sleep').state, { rng: seededRng('tycoon', r * 1000 + d, 'town') }).state;
        s = engine.outputPhase(Q, s, {}, {}, { rng: seededRng('tycoon', d, 'o') }).state;
      }
    }
    let sim = 0; for (let i = 0; i < 400; i++) sim += play(i * 7919 + 13, { weeks: 10, rest: 2, care: false, buy: 'none', pick: '우유', plain: true, who: [WHO], plots: ['콩', '콩', '콩'], lv: { 자연: 5, 휴양: 5 } }).sold;
    const a = sum / runs, b = sim / 400; return [Math.abs(a / b - 1) < 0.06, `봇 ${Math.round(a)} · 모의실험 ${Math.round(b)}`];
  });
}

console.log('━━ 💬 톡방 ━━');
{
  const M = SC.require('messenger'), room = (st, key) => st.msgr.rooms.find((r) => r.key === key), titles = (st, key) => room(st, key).msgs.map((m) => m.title || m.body);
  const calm = (schema = S) => { const q = JSON.parse(J(schema)); delete q.rules.randomEvents; return q; };   // 첫 소식 · 등급 사건은 그대로
  const LIVE = { feed: 99, water: 99, fuel: 99, power: 100, a_cond: 100, a_mood: 60, credits: 5000 };
  const send = (schema, st, key, body) => M.userMsg(schema, st, room(st, key).id, body), answer = (schema, st, key, from) => M.applyDelta(schema, st, [{ id: room(st, key).id, msgs: [{ from, body: '네' }] }]);
  check('톡방 — 합류 전에는 카나타가 방 · 답장 요청 · 본편 어디에도 없다. 깨어나면 제 방과 단체방이 생긴다', () => {
    const Q2 = calm(TWO); let s = turn(Q2, fresh(Q2), {}).state; send(Q2, s, 'a', '다들 어디 있어?');
    const before = [J(s.msgr), M.interactionPrompt(Q2, s, room(s, 'a').id, {}), String(engine.sendPhase(Q2, s, { rng: seededRng('t', 1, 's') }).promptBlock)].filter((x) => x.includes('카나타')).length, names = M.appView(Q2, s).rooms.map((r) => r.name).sort().join();
    s = turn(Q2, withVars(s, { b_in: true }), {}).state;
    return [!before && names === '브램 머서,섹터 7 협동조합,아즈키,중앙신용청' && M.appView(Q2, s).rooms.length === 6 && titles(s, 'b').length === 1 && room(s, 'home').members.join() === '아즈키,카나타', J([before, names, titles(s, 'b')])];
  });
  const weeks = (step) => {   // 여덟 주를 살며 일요일마다 이자를 내고, 주문은 짝수 번째만 채운다
    const Q2 = calm(); let s = fresh(Q2, LIVE), bills = 0, starts = 0, last = null; const orders = [], came = new Map(), note = () => ['coop', 'bram', 'bank'].forEach((id) => room(s, id).msgs.forEach((m) => came.set(`${id}|${J(m.time)}|${m.title}|${m.body}`, m)));   // 알림방은 스무 통까지만 남는다 — 올 때마다 적어 둔다
    for (let i = 0; i < 80 && look(Q2, s, 'week') <= 8; i++) {
      s = withVars(s, LIVE);
      if (look(Q2, s, 'weekday') === '일' && !s.vars.interest_paid) { bills++; s = engine.runInstant(Q2, s, 'pay_interest').state; }
      const id = `${s.vars.order_good}|${look(Q2, s, 'week') - (s.vars.order_span - s.vars.order_weeks)}`;
      if (s.vars.order_good !== '없음' && id !== last) { last = id; starts++; orders.push(s.vars.order_good); }
      if (starts % 2 === 0 && s.vars.order_left > 0) { const g = GOODS[s.vars.order_good]; s = withVars(s, { [g.v]: 60, [g.val]: 600 }); s = engine.runInstant(Q2, s, 'deliver').state; }
      s = turn(Q2, s, step(Q2, s)).state; note();
    }
    const all = [...came.values()], n = (re) => all.filter((m) => re.test(m.title || '')).length;
    return { bills, starts, rent: n(/^이번 주 이자/), paid: n(/^납부 확인/), order: n(/^(새 납품|술|대목|대목 술) 주문/), done: n(/^(납품 확인|잘 받았다)/), junk: all.filter((m) => /[{}]|undefined|NaN|null/.test(m.body + (m.title || ''))).length, orders: orders.join('') };
  };
  const fair = (r) => r.bills === 8 && r.rent === 8 && r.paid === 8 && r.starts >= 3 && r.order - r.starts >= 0 && r.order - r.starts <= 1 && !r.junk;   // 대목 주문은 3주짜리도 있다. 마지막 일요일의 예고 한 통은 아직 시작 전일 수 있다
  check('톡방 — 여덟 주를 🌙로 살면 이자 · 영수증은 일요일마다 한 통, 주문은 주문마다 한 통', () => { const r = weeks(() => ({ arm: ['sleep'] })); return [fair(r) && r.done === Math.floor(r.starts / 2), J(r)]; });
  check('톡방 — ⏩로 건너뛰어도 똑같이 온다', () => { const r = weeks((Q2, s) => (['월', '화', '수', '목', '금'].includes(look(Q2, s, 'weekday')) ? { ff: true } : { arm: ['sleep'] })); return [fair(r) && r.done === Math.floor(r.starts / 2), J(r)]; });
  check('톡방 — 알림마다 나오는 때가 있고, 글에 빈자리나 깨진 이름이 없다', () => {
    const Q2 = calm(TWO), sun = sunday(TWO), base = withVars(sun, { ...LIVE, order_good: '꿀', order_left: 0, order_weeks: 1, order_next: '없음', market_next: '—', interest_paid: true });
    const PROBE = { a_hello: {}, b_hello: { b_in: true }, bram_hello: {}, coop_order: { order_next: '꿀' }, coop_due: { order_left: 9 }, coop_done: {}, bram_order: { order_good: '술', order_left: 15, order_weeks: 2 }, bram_due: { order_good: '술', order_left: 3 }, bram_done: { order_good: '술' },
      market: { market_next: MARKETS[0].text }, sky: { ft_1: 35, ft_2: 35, ft_3: -20, ft_4: -20 }, wx_rain: { wx_kind: '장마', wx_from: 15, wx_to: 28 }, wx_dry: { wx_kind: '가뭄', wx_from: 15, wx_to: 35 }, wx_storm: { wx_storm: 3 }, wx_snow: { snow_mon: 8, snow_kind: 2 }, town_open: { town_life_old: 1, town_life: 2 }, town_sale: { sale_left: 3 }, town_spark: { spark_on: true }, paper_hello: { paper_intro: true }, paper_last: { paper_free: 0 }, town_ship: { rumor_good: '술', rumor_by: 5, rumor_left: 7 }, rank: { fame: 120 }, relief: { credits: 0, milk: 0, milk_val: 0, honey: 0, honey_val: 0, liquor: 0, liquor_val: 0, water: 0, fuel: 0, feed: 0 }, bill: { owed: 134, due_water: 20, due_power: 42, due_heat: 72 }, relief_sent: { relief_owed: 120 }, rent: { interest_paid: false }, rent_paid: {}, market_week: { difficulty: '지옥', market: MARKETS_BY.지옥[0].text }, rent_up: { difficulty: '지옥', b_in: true }, dun: { arrear: RENT, late: 1 }, seized: { seize_n: 1, seize_old: RENT, seize_due: RENT, seize_fee: 40, credits: -140 }, debt_clear: { debt: 0 }, a_eve: { b_in: true, b_birth: '2186-4-9' }, b_eve: { b_in: true, a_birth: '2186-4-9' }, a_call: { a_int: 100 }, b_call: { b_in: true, b_int: 100, b_bond: 3 },
      pl_open: { pl_on: true }, pl_hit: { pl_on: true, pl_hit: '벨드라 전역', sh_veldra: 40 }, pl_rival: { pl_on: true, rv_at: '고리 정거장' }, vy_open: { pl_on: true, sh_veldra: 40 }, vy_low: { pl_on: true, sh_veldra: 40, town_industry: 5 }, vf_soon: { pl_on: true, sh_veldra: 40, time_epoch: sun.vars.time_epoch + 50 * 1440 }, subs_up: { subs: 210, cast_top: 6 }, promo_hint: { b_in: true },
      open_first: { seq_on: true }, open_out: { seq_on: true }, open_market: { seq_on: true }, kit_hint: { seq_on: true, time_epoch: sun.vars.time_epoch + 7 * 1440 }, town_offer: { seq_on: true, fame: T.fame.at[T.unlock.town] },
      ...Object.fromEntries(['a', 'b'].flatMap((id, i) => [[`${id}_air`, { b_in: true, free_who: DUO[i].name, free_no: i + 1 }], [`${id}_sulk`, { b_in: true, feud_left: 2, feud_a: DUO[0].name, feud_b: DUO[1].name, feud_no: 1 }], [`${id}_vow`, { b_in: true, pledge: DUO[i].name, pledge_left: 2, pledge_no: 1 }]])) };
    const side = { side_no: 1, side_title: '마을 잔치 준비', side_good: '술', side_qty: 3, side_left: 3, side_due: 10, side_stage: '제안' };
    const received = { ...side, side_stage: '완료', side_left: 0, side_paid: 75 };
    Object.assign(PROBE, {
      coop_side: { ...side, side_buyer: '마을 이장' }, coop_thanks: { ...received, side_buyer: '마을 이장' },
      bram_side: { ...side, side_buyer: '브램 머서' }, bram_thanks: { ...received, side_buyer: '브램 머서' },
    });
    // 같은 방의 서로 배타적인 알림은 한 규칙에서 갈라진다. 양쪽 문구와 링크를 모두 확인한다.
    const variants = { market_week: 'market', wx_dry: 'wx_rain', promo_hint: 'subs_up', paper_hello: 'paper_last', coop_thanks: 'coop_side', bram_side: 'bram_hello', bram_thanks: 'bram_hello' };
    const pairs = { market: ['다음 달 시세표', 'market'], market_week: ['이번 주 시세표', 'market'], wx_rain: ['장마 예보', 'sky'], wx_dry: ['가뭄 예보', 'sky'], promo_hint: ['방송으로 알려 보시면 어떨까요', 'cast'], subs_up: ['방송 구독자 210명', 'cast'] };
    Object.assign(pairs, {
      paper_hello: ['「주간 밀브룩」을 넣어 드립니다', 'paper'], paper_last: ['무료로 보내 드리는 신문은 이번 주까지입니다', 'paper'],
      coop_side: ['납품 의뢰 · 마을 이장', 'orders'], coop_thanks: ['의뢰 완료 · 마을 이장', 'orders'],
      bram_side: ['납품 의뢰', 'orders'], bram_thanks: ['의뢰한 물건 잘 받았다', 'orders'],
    });
    const notices = TWO.messenger.notices, cases = [...notices.map((n) => [n.id, n]), ...Object.entries(variants).map(([id, k]) => [id, notices.find((n) => n.id === k)])];
    const got = Object.fromEntries(cases.map(([id, n]) => {
      const s = withVars(base, PROBE[id] || {}); s.msgr = { seq: 1, active: null, rooms: [] }; const one = { ...Q2, messenger: { ...Q2.messenger, notices: [n] } }; M.syncRooms(one, s); M.runNotices(one, s);
      const m = s.msgr.rooms.flatMap((r) => r.msgs)[0];
      if (pairs[id] && (m?.title !== pairs[id][0] || m?.go !== pairs[id][1])) return [id, null];
      return [id, m ? `${m.title ? `[${m.title}] ` : ''}${m.body.replace(/\n/g, ' / ')}` : null];
    }));
    const wrong = Object.entries(got).filter(([id, t]) => !PROBE[id] || !t || /[{}]|undefined|NaN|null|\s{2}/.test(t));
    if (process.env.TALK_SHOW) console.log(Object.entries(got).map(([k, v]) => `      ${k}: ${v}`).join('\n'));
    return [!wrong.length && Object.keys(got).length === Object.keys(PROBE).length, J(wrong) + ` ${Object.keys(got).length}가지`];
  });
  check('톡방 — 그날 첫 답장이면 밤에 기분이 1 더 오른다. 채팅으로 이미 가득 챙긴 날엔 안 넘친다', () => {
    const Q2 = calm(), s0 = turn(Q2, fresh(Q2, { ...LIVE, a_mood: 50 }), {}).state, mood = (n, care = 0) => { const s = withVars(s0, { a_care: care }); for (let i = 0; i < n; i++) { send(Q2, s, 'a', '고생했어'); answer(Q2, s, 'a', '아즈키'); } return turn(Q2, { ...s }, { arm: ['sleep'] }).state.vars.a_mood; };
    turnNo = 5000; const a = mood(0); turnNo = 5000; const b = mood(1); turnNo = 5000; const c = mood(3); turnNo = 5000; const full = mood(0, T.heart.care); turnNo = 5000; const over = mood(1, T.heart.care);
    return [b === a + 1 && c === b && over === full, J([a, b, c, full, over])];
  });
  check('톡방 — 탱크에 든 사람은 답을 못 하고, 나오면 다시 된다', () => {
    const Q2 = calm(TWO), s = withVars(turn(Q2, fresh(Q2, { ...LIVE, b_in: true }), {}).state, { grow_who: '아즈키', grow_left: 3 }), id = room(s, 'a').id, a = M.canSend(Q2, s, id), g = M.interactionPrompt(Q2, s, room(s, 'home').id, {}), b = M.canSend(Q2, withVars(s, { grow_left: 0 }), id);
    return [a.ok && a.wait === '탱크에서 재조정 중' && g.includes('방 멤버 (주인공 제외): 카나타') && b.ok && !b.wait, J([a, b])];
  });
  check('톡방 — 모두 말투가 있고, 답장 요청에 지금 값이 찬다', () => {
    const Q2 = calm(TWO), s = turn(Q2, fresh(Q2, { b_in: true }), {}).state, miss = Object.entries(TWO.messenger.people).filter(([, p]) => !p.voice).map(([n]) => n);
    const p = ['a', 'b', 'bram', 'home'].map((k) => { send(Q2, s, k, '안녕'); return M.interactionPrompt(Q2, s, room(s, k).id, {}); });
    return [!miss.length && p.every((x) => x.includes('[지금] 2187-04-02(월)') && !/undefined|\{\w+\}/.test(x.split('출력 형식')[0])) && p[1].includes('machine-gun') && p[2].includes('무뚝뚝'), miss.join() || p[2].split('\n').slice(1, 5).join(' / ')];
  });
  check('톡방 — 하던 판에 덮으면 지금 일이 한 번 오고, 다음 턴엔 조용하다', () => {
    const got = fs.readdirSync(__P('점검세이브')).filter((f) => !/^\d\d-/.test(f)).map((f) => {
      const cur = JSON.parse(fs.readFileSync(__P('점검세이브', f), 'utf8')).current; delete cur.msgr; const Q2 = calm(), count = (s) => s.msgr.rooms.reduce((n, r) => n + r.msgs.length, 0);
      const a = turn(Q2, engine.reconcileState(Q2, cur), {}).state, b = turn(Q2, a, {}).state; return [f.slice(0, 2), count(a), count(b)];
    });
    return [got.length === 9 && got.every(([, a, b]) => a >= 3 && a <= 9 && b === a), J(got)];
  });
}

console.log('━━ 💞 인연 ━━');
{
  const BM = SC.require('bond'), { evaluate } = SC.require('expr'), SHOP_ITEMS = require('./shop').ITEMS, room = (s, key) => s.msgr.rooms.find((r) => r.key === key), go = (st, id) => { const s = JSON.parse(J(st)), r = BM.askBond(S, s, id); return { ...r, st: s }; }, Q0 = quiet();
  check('인연 — 사람마다 태도 다섯 · 장면 넷 · 톡 넷. 길이가 맞고, 서로 다르고, 안 쓰기로 한 말이 없다', () => {
    const bad = PEOPLE.flatMap((p) => { const b = p.bond; if (!b) return [`${p.name}: 없음`]; const all = [...b.manner, ...b.scene, ...b.call];
      return [b.manner.length !== 5 && '태도 수', b.scene.length !== 4 && '장면 수', b.call.length !== 4 && '톡 수', b.manner.some((x) => x.length > 64) && '태도가 길다', b.scene.some((x) => x.length > 110 || x.length < 40) && '장면 길이', new Set(all).size !== 13 && '겹침', b.scene.some((x) => !x.includes(p.name)) && '장면에 이름', all.some((x) => /[{}]|\d살|아이처럼|어린|소녀|소년|낯섦|친숙|친애|연모|상애/.test(x)) && '안 쓰는 말'].filter(Boolean).map((x) => `${p.name}: ${x}`); });
    const pics = S.bonds.people.filter((p) => { const [key, , emo, no] = p.img.split('.'); return !PICS[key]?.face?.some((x) => x === `${emo}.${no}` || x === emo); }).map((p) => p.img);
    return [!bad.length && !pics.length && S.bonds.people.length === READY.length, J([bad, pics])];
  });
  check('인연 — 대화로는 하루 다섯까지, 이튿날 다시 오른다', () => {
    let s = fresh(S, { a_int: 40 }); for (let i = 0; i < 4; i++) s = turn(Q0, s, { changes: { a_int: 3 } }).state; const day1 = s.vars.a_int; s = turn(Q0, s, { arm: ['sleep'] }).state; s = turn(Q0, s, { changes: { a_int: 3 } }).state;
    return [day1 === 45 && s.vars.a_int === 48, J([day1, s.vars.a_int])];
  });
  check('인연 — 가득 차면 톡이 오고, 단추 → 다음 답이 그 사람의 장면 → 단계 +1 · 0부터 · 카드 · 업적', () => {
    const st = turn(Q0, fresh(S, { a_int: 100 })).state, home = room(st, 'a').msgs.some((m) => m.body === PEOPLE[0].bond.call[0]), a = go(st, 'a'), t = turn(Q0, a.st, {}), p = String(t.send.promptBlock), card = (t.state.papers.now || []).find((x) => x.look === 'bond');
    return [home && a.armed && p.includes('[둘만의 장면]') && p.includes(PEOPLE[0].bond.scene[0]) && t.state.vars.a_bond === 1 && t.state.vars.a_int === 0 && card?.bond[1] === '친숙' && !!t.state.ach.got.first_tie, J([home, a.blocked, t.state.vars.a_bond, card?.bond])];
  });
  check('인연 — 낯섦에서 상애까지 네 장면, 상애 뒤에는 부르지 않는다', () => {
    let s = fresh(S, { a_int: 100 }); const names = [];
    for (let i = 0; i < 4; i++) { s = turn(Q0, go(withVars(s, { a_int: 100 }), 'a').st, {}).state; names.push(look(S, s, 'bond_a')); }
    s = withVars(s, { a_int: 100 }); return [names.join() === '친숙,친애,연모,상애' && !!go(s, 'a').blocked && look(S, s, 'bond_ready') === '' && look(S, s, 'tie_n') === 0 && !!s.ach.got.true_tie, J(names)];
  });
  check('인연 — 탱크에 들었거나 쓰러진 사람은 못 만난다', () => { const s = fresh(S, { a_int: 100 }); return [!go(s, 'a').blocked && !!go(withVars(s, { grow_who: '아즈키', grow_left: 3 }), 'a').blocked && !!go(withVars(s, { a_down: 2 }), 'a').blocked, '']; });
  check('인연 — 메인에게는 식구만, 지금 단계의 태도로. 현황에도 단계 이름이 선다', () => {
    const p = String(engine.sendPhase(TWO, fresh(TWO, { a_bond: 3, a_int: 20 }), { rng: seededRng('t', 1, 's') }).promptBlock), tie = p.slice(p.indexOf('[사이]')).split('\n');
    return [tie[1].includes(PEOPLE[0].bond.manner[3]) && !p.includes('카나타') && p.includes('매니저와는 연모(20/100)'), tie.slice(0, 2).join(' / ')];
  });
  check('인연 — 좋아하는 간식 +1 · 용품 +3, 축하하는 날은 두 배에 5 더. 안 좋아하는 것은 그대로', () => {
    const p = PEOPLE[0], give = (what, day = {}) => { const it = SHOP_ITEMS.find((x) => x.name === what); const s = fresh(S, { a_int: 10, gift_who: p.name, gift_what: what, [it.it]: 1, ...day }); return engine.runInstant(S, s, 'give').state.vars.a_int - 10; }, other = SHOP_ITEMS.find((x) => x.kind === '간식' && x.name !== p.snack && !x.all).name;
    const day = { a_birth: '2186-4-2' }, g = [give(p.snack), give(p.goods), give(other), give(p.snack, day), give(p.goods, day), give(other, day)];
    return [J(g) === '[1,3,0,7,11,5]', J(g)];
  });
  check('인연 — 하던 채팅: 친밀도는 낯섦의 숫자로 이어지고, 이룬 업적은 그대로, 단계가 올라도 카탈로그 사건이 닫히지 않는다', () => {
    const old = JSON.parse(J(fresh(S, { a_int: 72 }))); for (const v of S.bonds.people) delete old.vars[v.stage]; delete old.bonds; delete old.vars.bond_ask; old.ach = { got: { close_one: { a: '3주차', t: 5 } }, n: {}, on: {}, now: [], wait: [], tell: [] };
    const s = turn(Q0, engine.reconcileState(S, old), {}).state, cat = S.rules.randomEvents.table.find((e) => e.id === 'catalog').when, open = (o) => !!evaluate(cat, engine.makeLookup(S, withVars(fresh(S), { credits: 900, ...o }).vars), null);
    return [s.vars.a_int === 72 && s.vars.a_bond === 0 && !!s.ach.got.close_one && open({ a_int: 30 }) && !open({ a_int: 5 }) && open({ a_int: 5, a_bond: 1 }), J([s.vars.a_int, s.vars.a_bond])];
  });
  check('인연 — 할 일 줄과 앱', () => { const s = fresh(S, { a_int: 100 }), todo = S.party.home.todo.filter((t) => t.tab === 'bonds' && t.when.includes('bond_')), on = (x) => todo.map((t) => !!evaluate(t.when, engine.makeLookup(S, x.vars), null)); return [J(on(s)) === '[false,true]' && J(on(go(s, 'a').st)) === '[true,false]' && S.party.tabs.some((t) => t.panel === 'bonds'), J([on(s), on(go(s, 'a').st)])]; });
}

console.log('━━ 🪐 행성 시장 ━━');
{
  const keep = turnNo, PL = require('./planet'), ST = require('./story'), { evaluate } = SC.require('expr'), { EPOCH_KEY } = SC.require('time'), { applyUpgrade } = SC.require('party'), R = PL.REGIONS, N = T.planet, [V, RG, TV, LN, CR] = R;   // 끝에서 turnNo를 되돌린다 — 뒤 시험의 굴림을 안 민다
  const bot = (re) => { const q = JSON.parse(J(TWO)); delete q.rules.randomEvents; q.rules.events = q.rules.events.filter((e) => re.test(e.id)); return q; }, Z = bot(/^story_/), prompt = (t) => String(t.send.promptBlock);
  const later = (s, min) => { const x = JSON.parse(J(s)); x.vars[EPOCH_KEY] += min; return x; };
  // 완납 뒤의 일요일 — 재고와 돈이 넉넉하고, 벨드라에 지점이 하나
  const FULL = { milk: 40, milk_val: 320, honey: 20, honey_val: 340, liquor: 10, liquor_val: 240, water: 60, water_val: 180, fuel: 40, fuel_val: 200 }, CALM = { debt: 0, interest_paid: true, owed: 0, feed: 90, order_good: '없음', order_left: 0, order_next: '없음', market: '평소 값', market_next: '—', visit_kind: 0, visit_who: '' };
  const SUN0 = sunday(Z, { ...CALM, credits: 50000, wk_start: 50000, pl_on: true, scn_idx: 5, story_day: 1, br_veldra: 1 }), sun = (v = {}) => withVars(SUN0, v), night = (s, arm = []) => turn(Z, s, { arm: [...arm, 'sleep'] }).state;
  const OFF = { rv_roll: 1 };
  /** 경쟁 회사가 안 나오는 밤만 — 굴림이 걸리면 다시 */
  const still = (s, arm) => { for (let i = 0; i < 40; i++) { const r = night(s, arm); if (!r.vars.rv_at) return r; } throw new Error('할인이 안 그친다'); };

  check('행성 — 다섯 지역. 다섯 품목이 저마다 두 곳에서 팔리고, 자리와 회사가 안 겹친다. 회사 이름은 1부에서 온다', () => {
    const count = Object.keys(GOODS).map((j) => R.filter((r) => r.goods.includes(j)).length), u = (f) => new Set(R.map(f)).size === R.length, src = fs.readFileSync(__P('planet.js'), 'utf8');
    return [R.length === 5 && count.every((n) => n === 2) && u((r) => r.rival) && u((r) => r.name) && u((r) => J(r.at)) && CR.rival === ST.COMPANY && !src.includes(ST.COMPANY + "'") && R.every((r) => r.cost.length === 3 && r.pay.length === 3 && r.spots.length === 3 && r.rest + N.step * 3 < 100), J(count)];
  });
  // ═══ 🏅 명성의 뒤 등급 (rev 61) — numbers.js의 fame.far ═══
  check('명성 — 등급 여덟. 이름 · 문턱 · 보너스 · 휴일 수당의 줄 수가 같고, 문턱은 갈수록 멀고 보너스는 커진다. 이름 끝이 ㄹ받침이 아니다(「…로 불린다」)', () => {
    const F = T.fame, n = F.names.length, gaps = F.at.slice(1).map((x, i) => x - F.at[i]), lk = (fame, k, more = {}) => look(Z, sun({ fame, ...more }), k), top = F.at[n - 1];
    const ranks = [F.at[F.far.from] - 1, F.at[F.far.from], F.at[F.far.from + 1], top].map((f) => lk(f, 'rank'));
    return [n === 8 && F.at.length === n && F.bonus.length === n && T.year.holiday.pay.length === n && F.far.off.length === n - F.far.from && F.far.pull.length === n - F.far.from && gaps.every((g, i) => !i || g > gaps[i - 1]) && F.bonus.every((b, i) => !i || b > F.bonus[i - 1]) && F.names.every((x) => (x.charCodeAt(x.length - 1) - 0xac00) % 28 !== 8) && new Set(F.names).size === n
      && J(ranks) === J([F.far.from - 1, F.far.from, F.far.from + 1, n - 1]) && lk(top, 'rank_name') === F.names[n - 1] && lk(top, 'rank_next') === 0 && lk(F.at[F.far.from], 'rank_next') === F.at[F.far.from + 1] - F.at[F.far.from] && lk(top, 'order_base', { upg_office: 0 }) === F.bonus[n - 1] && lk(top, 'holiday_pay') === T.year.holiday.pay[n - 1]
      && TWO.rules.events.filter((e) => /^rank_\d$/.test(e.id)).length === n - 1 && TWO.rules.events.find((e) => e.id === `rank_${F.far.from}`).notify.includes('싸게 자리를 얻는다') && !TWO.rules.events.find((e) => e.id === `rank_${F.far.from - 1}`).notify.includes('싸게'), J([ranks, gaps])];
  });
  check('명성 — 뒤 등급의 이름값: 지점 값이 5 · 10 · 15% 싸지고, 집중 지역만 일요일 밤에 0.5 · 1 · 1.5%p 더 오른다. 앞 등급에는 없고, 지점의 상한은 안 넘는다', () => {
    const F = T.fame, at = (k) => F.at[F.far.from + k], lk = (v, k) => look(Z, sun(v), k), off = [F.at[F.far.from] - 1, at(0), at(1), at(2)].map((fame) => lk({ fame }, 'fame_off')), pull = [F.at[F.far.from] - 1, at(0), at(1), at(2)].map((fame) => lk({ fame }, 'fame_pull'));
    const buy = (fame) => { const r = applyUpgrade(Z, sun({ fame, sh_veldra: 40 }), 'br_veldra'); return r.ok ? SUN0.vars.credits - r.changes.credits : r; }, sold = { sw_milk: 100, pl_focus: V.name }, gp = (fame, more = {}) => lk({ fame, ...sold, ...more }, 'gp_veldra');
    const n0 = still(sun({ fame: at(0) - 1, ...sold, ...OFF })).vars.sh_veldra, n2 = still(sun({ fame: at(2), ...sold, ...OFF })).vars.sh_veldra, app = screen(Z, sun({ fame: at(1) }), 'planet');
    return [J(off) === J([0, ...F.far.off]) && J(pull) === J([0, ...F.far.pull.map((x) => x * 2)]) && buy(at(0) - 1) === V.cost[1] && J([0, 1, 2].map((k) => buy(at(k)))) === J(F.far.off.map((o) => Math.round(V.cost[1] * (100 - o) / 100)))
      && gp(at(0) - 1) === 8 && gp(at(0)) === 9 && gp(at(2)) === 11 && gp(at(2), { pl_focus: RG.name }) === 4 && gp(at(2), { sh_veldra: 38 }) === 2 && gp(at(2), { sw_milk: 0 }) === 0 && n2 - n0 === 3
      && lk({ fame: at(0) - 1, sh_veldra: 40 }, 'pl_need_cost') === V.cost[1] && lk({ fame: at(1), sh_veldra: 40 }, 'pl_need_cost') === Math.round(V.cost[1] * 0.9) && app.includes('이름값') && !/undefined|NaN/.test(app), J([off, pull, buy(at(0) - 1), [0, 1, 2].map((k) => buy(at(k))), gp(at(0) - 1), gp(at(2)), n2 - n0])];
  });
  check('행성 — 세 막의 글은 길이가 알맞고, 식구의 이름이 없다. 지점의 글에는 매니저가 갔다는 말이 없다', () => {
    const all = PL.ACTS.flatMap((a) => [a.notify, a.secret]), say = R.flatMap((r) => r.spots);
    return [PL.ACTS.every((a) => a.notify.length <= 330 && a.secret.length <= 230) && ![...all, ...say].some((x) => /undefined|\{/.test(x) || READY.some((p) => x.includes(p.name))) && !say.some((x) => /매니저/.test(x)), J(all.map((x) => x.length))];
  });
  check('행성 — 빚이 남은 동안에는 앱도, 현황도, 회사 이름도 없다', () => {
    const s = fresh(Z, { debt: 100, pl_wait: 0 }), t = turn(Z, s), p = prompt(t) + J(engine.buildAuxPrompt(Z, s, '글', '말', '')), home = screen(TWO, s), bad = [...R.map((r) => r.rival), '행성 시장', '오르빗', '리네아', '토르바'].filter((w) => p.includes(w) || home.includes(w));
    return [!bad.length && !/🪐/.test(home) && nights(Z, s, 3).vars.pl_wait === 0, J(bad)];
  });
  check('행성 — 완납하고 두 주 뒤 평일 낮에 열린다. 회사 편지에 답을 안 했으면 기다린다. 하던 판에 덮어도 같다', () => {
    const base = withVars(later(fresh(Z), 350 * 1440), { ...CALM, credits: 9000, scn_idx: 4, scn_turns: 9, story_day: 123, story_sent: true, story_reply: '거절' }); for (const k of Object.keys(base.vars)) if (/^(pl_|sh_|br_|gn_|sw_|rv_)/.test(k)) delete base.vars[k];
    const run = (st, days) => { let s = st; for (let i = 1; i <= days; i++) { const t = turn(Z, withVars(s, { ...CALM, credits: 9000 }), { arm: ['sleep'] }); s = t.state; if (look(Z, s, 'scn_act') === 'beyond') return [i, look(Z, s, 'weekday'), look(Z, s, 'day_id'), s.vars.pl_on, s]; } return [0, '', '', s.vars.pl_on, s]; };
    const a = run(base, 30), b = run(withVars(base, { story_reply: '—' }), 22), t = turn(Z, a[4]), p = prompt(t), q = prompt(turn(Z, t.state));
    return [a[0] >= N.wait && a[0] <= N.wait + 6 && a[1] !== '일' && a[2] === '' && a[3] === true && b[0] === 0 && b[3] === false && p.includes(PL.ACTS[0].notify) && !q.includes(PL.ACTS[0].notify) && q.includes(PL.ACTS[0].secret) && q.includes('[행성 시장]') && q.includes('답장을 보냈다') && /🪐/.test(screen(Z, t.state)), J([a.slice(0, 4), b.slice(0, 4)])];
  });
  check('점유율 — 찾는 품목이 그 주 출하값의 절반을 넘으면 2%p, 4분의 1부터 1.5, 그 아래 1. 안 팔았거나 지점이 없으면 0. 집중 지역은 두 배', () => {
    const at = (v, more = {}) => still(sun({ pl_focus: RG.name, ...Object.fromEntries(Object.values(GOODS).map((g) => ['sw_' + g.v, 0])), ...v, ...more })).vars.sh_veldra / 2;
    const g = [at({ sw_milk: 60, sw_honey: 40 }), at({ sw_milk: 50, sw_honey: 50 }), at({ sw_milk: 10, sw_water: 15, sw_honey: 75 }), at({ sw_water: 10, sw_honey: 90 }), at({ sw_honey: 100 }), at({}), at({ sw_milk: 100 }, { br_veldra: 0 }), at({ sw_milk: 60, sw_honey: 40 }, { pl_focus: V.name }), at({ sw_water: 10, sw_honey: 90 }, { pl_focus: V.name })];
    return [J(g) === J([2, 1.5, 1.5, 1, 0, 0, 0, 4, 2]), J(g)];
  });
  check('점유율 — 장터에서 판 것과 납품한 것을 센다. 파는 값은 시장이 없을 때와 같고, 일요일 밤에 0부터 다시 센다', () => {
    const s = sun({ ...FULL, order_good: '우유', order_left: 15, order_weeks: 2 }), w = ['deliver', 'sell_milk', 'sell_honey', 'sell_water'], go = (st) => w.reduce((x, id) => engine.runInstant(Z, x, id).state, st), a = go(s), b = go(withVars(s, { pl_on: false }));
    const n = still(a), gone = Object.values(GOODS).every((g) => n.vars['sw_' + g.v] === 0);
    return [a.vars.credits === b.vars.credits && a.vars.sw_milk === 320 && a.vars.sw_honey === 340 && a.vars.sw_water === 180 && a.vars.sw_liquor === 0 && gone && n.vars.sh_veldra === 8, J([a.vars.sw_milk, a.vars.sw_honey, a.vars.sw_water, n.vars.sh_veldra])];
  });
  check('점유율 — 지점의 상한에서 멈추고, 평일 밤에는 안 움직인다. 화면의 미리보기가 그 밤의 정산과 같다', () => {
    const s = sun({ sw_milk: 80, sw_honey: 20, sh_veldra: 37 }), pre = look(Z, s, 'gp_veldra'), n = still(s), cap = still(withVars(n, { ...CALM, ...later(SUN0, 0).vars, sh_veldra: n.vars.sh_veldra, sw_milk: 80 })), mon = night(withVars(n, { sw_milk: 500, sh_veldra: 10 }));
    return [pre === 3 && n.vars.sh_veldra === 40 && n.vars.gn_veldra === 3 && cap.vars.sh_veldra === 40 && mon.vars.sh_veldra === 10 && mon.vars.sw_milk === 500, J([pre, n.vars.sh_veldra, cap.vars.sh_veldra, mon.vars.sh_veldra])];
  });
  check('판촉 — 집중 지역만 더 오르고, 돈은 정산서의 마을 · 그 밖에 적힌다. 상한이거나 찾는 것을 안 팔았거나 남는 돈이 모자라면 안 나간다', () => {
    const go = (v) => { const s = sun({ sw_milk: 80, sw_honey: 20, pl_promo: '크게', ...v }), n = still(s); return [n.vars.pl_ad, n.vars.sh_veldra - (s.vars.sh_veldra || 0), n.vars.lw_etc - (s.vars.wk_etc || 0) - n.vars.pl_got]; };
    const g = [go({}), go({ pl_promo: '보통' }), go({ sh_veldra: 40 }), go({ sw_milk: 0 }), go({ credits: 2500, wk_start: 2500 }), go({ pl_focus: RG.name })];
    return [J(g) === J([[3000, 12, -3000], [1000, 10, -1000], [0, 0, 0], [0, 0, 0], [0, 8, 0], [0, 4, 0]]), J(g)];
  });
  check('목표 — 채운 그 밤부터 매주 보너스가 들어온다. 정산서와 남은 돈이 맞고, 협동조합이 한 번 알린다', () => {
    const s = sun({ sw_milk: 80, sw_honey: 20, sh_veldra: 38, br_veldra: 2 }), n = still(s), again = still(withVars(SUN0, { ...Object.fromEntries(Object.entries(n.vars).filter(([k]) => /^(sh_|br_|pl_)/.test(k))) })), note = Z.messenger.notices.find((x) => x.id === 'pl_hit');
    const live = (st) => !!evaluate(note.when, engine.makeLookup(Z, st.vars), null);
    return [n.vars.pl_hit === V.name && n.vars.pl_got === V.pay[0] && n.vars.credits === s.vars.credits + V.pay[0] && n.vars.lw_etc === (s.vars.wk_etc || 0) + V.pay[0] && live(n) && again.vars.pl_hit === '' && again.vars.pl_got === V.pay[0] && !live(again) && engine.renderTemplate(note.text, engine.makeLookup(Z, n.vars)).includes(V.name + '에서'), J([n.vars.pl_hit, n.vars.pl_got, again.vars.pl_got])];
  });
  check('경쟁 회사 — 다섯 주에 한 번꼴로 한 곳을 2%p 깎는다. 채운 목표 아래로는 안 내려가고, 깎을 것이 없으면 안 온다', () => {
    const base = sun({ pl_focus: CR.name, sh_veldra: 41, sh_ring: 60, sh_torva: 80, sh_linea: 47, sh_core: 3, br_veldra: 2, br_ring: 2, br_torva: 3, br_linea: 2, br_core: 1 }), hit = {}; let n = 0, bad = '';
    for (let i = 0; i < 400; i++) { const r = night(base).vars, who = R.find((x) => x.name === r.rv_at); if (!who) { if (R.some((x) => r[x.sh] !== base.vars[x.sh])) bad = '그냥 바뀜'; continue; } n++; hit[who.id] = base.vars[who.sh] - r[who.sh]; if (R.some((x) => x !== who && r[x.sh] !== base.vars[x.sh])) bad = '다른 곳도'; }
    const none = Array.from({ length: 60 }, () => night(sun({ sh_veldra: 40 })).vars.rv_at).filter(Boolean).length;
    return [!bad && n > 50 && n < 115 && J(Object.entries(hit).sort()) === J([['core', 3], ['linea', 4], ['ring', 4], ['veldra', 1]]) && !none, J([n, hit, bad, none])];
  });
  check('지점 — 앞 지역이 20%를 채워야 다음 지역이 열린다. 일요일에만 올리고, 구제 대출이 있으면 못 올린다. 세 단계까지', () => {
    const buy = (s, id) => { const r = applyUpgrade(Z, s, id); return r.ok ? s.vars.credits - r.changes.credits : 0; }, s = sun({ br_veldra: 0 }), mon = still(s);
    const g = [buy(s, 'br_veldra'), buy(s, 'br_ring'), buy(sun({ sh_veldra: 39 }), 'br_ring'), buy(sun({ sh_veldra: 40 }), 'br_ring'), buy(sun({ sh_veldra: 40, br_ring: 1 }), 'br_ring'), buy(sun({ br_veldra: 3 }), 'br_veldra'), buy(sun({ relief_owed: 10 }), 'br_veldra'), buy(mon, 'br_veldra'), buy(sun({ credits: 100 }), 'br_veldra')];
    return [J(g) === J([V.cost[0], 0, 0, RG.cost[0], RG.cost[1], 0, 0, 0, 0]), J(g)];
  });
  check('2부의 막 — 코어 월드가 열리면 맞은편 가게, 60%를 채우면 마지막 편지. 첫 줄은 1부에서 고른 답을 따른다. 계약서는 그 장면 뒤에', () => {
    const MON2 = withVars(later(still(SUN0), 14 * 1440), { ...CALM, scn_idx: 5, scn_turns: 9, story_day: 0 }), step = (v) => { const a = turn(Z, withVars(MON2, v)), b = turn(Z, a.state); return [look(Z, a.state, 'scn_act'), prompt(b), a.state, b.state]; }, deal = Z.papers.items.find((x) => x.id === 'planet_deal'), open = (st) => !!evaluate(deal.when, engine.makeLookup(Z, st.vars), null);
    const none = step({ sh_linea: 39 }), across = step({ sh_linea: 40 }), ends = PL.ACTS[2].first.map(([reply, line]) => { const e = step({ scn_idx: 6, sh_linea: 60, sh_core: 120, story_reply: reply }); return e[0] === 'noauction' && e[1].includes(line) && e[1].includes(PL.ACTS[2].notify) && !open(e[2]) && open(e[3]) && !prompt(turn(Z, e[3])).includes('편지의 첫 줄'); });
    return [none[0] === 'beyond' && across[0] === 'across' && across[1].includes('유리창에') && ends.length === 3 && ends.every(Boolean) && !!look(Z, across[2], 'story_told'), J([none[0], across[0], ends, across[1].includes('유리창에'), look(Z, across[2], 'story_told')])];
  });
  check('행성 앱 — 별 지도와 지역마다 한 장. 안 열린 곳은 잠겨 있고 언제 열리는지 적혀 있다. 이상한 글자가 없다', () => {
    const s = sun({ sw_milk: 80, sw_honey: 20, sh_veldra: 25, br_veldra: 1, pl_promo: '보통' }), app = screen(Z, s, 'planet', 'pl_focus'), shop = screen(Z, s, 'branch'), late = screen(Z, sun({ sh_veldra: 120, br_veldra: 3, sh_ring: 41, br_ring: 1, gn_ring: -3, rv_at: RG.name }), 'planet'), home = screen(Z, sun({ sh_veldra: 40 }));
    return [app.includes('12.5%') && app.includes('벨드라 낙농연합 62.5% · 그 밖 25%') && app.includes('+5%p') && app.includes('1,000cr이 나간다') && app.includes('벨드라 전역이 20%를 채우면 열린다') && shop.includes('10,000cr 올리기') && late.includes('목표를 다 채웠다') && late.includes('−1.5%p') && late.includes('할인을 걸었다') && home.includes('벨드라 전역의 지점을 올릴 수 있다 — 10,000cr') && ![app, shop, late, home].some((x) => /undefined|NaN|[{}]/.test(x)), app.slice(200) + ' ／ ' + shop.slice(60) + ' ／ ' + late.slice(300, 1100)];
  });
  check('행성 앱 — 집중 지역이 찾는 것을 아무도 안 만들면 카드와 할 일이 까닭을 알려 준다. 맡기거나 벌써 팔았으면 없다', () => {
    const v = { sh_veldra: 40, br_veldra: 1, br_ring: 1, pl_focus: RG.name, credits: 100, wk_start: 100 }, say = '술이나 연료를 맡은 사람이 없다', todo = '집중 지역이 찾는 술이나 연료 담당이 없다', app = (m) => screen(Z, sun({ ...v, ...m }), 'planet'), home = (m) => screen(Z, sun({ ...v, ...m }));
    return [app({}).includes(say) && home({}).includes(todo) && !app({ a_job: '술' }).includes(say) && !home({ a_job: '연료' }).includes(todo) && !app({ sw_liquor: 30 }).includes(say) && !home({ pl_focus: V.name }).includes('담당이 없다'), app({}).slice(400, 900)];
  });
  check('행성 — 신문과 현황에는 열린 곳만 나온다. 신문은 목표를 채운 일과 할인만 안다', () => {
    const say = (tpl, v) => engine.renderTemplate(tpl, engine.makeLookup(Z, sun(v).vars)), line = Z.promptState.template.split('\n').find((x) => x.includes('행성 시장')), F = Z.gazette.facts.slice(-4, -2), a = say(line, { sh_veldra: 41 }), b = say(line, { sh_veldra: 11 });
    return [a.includes('벨드라 전역 20.5%') && a.includes('고리 정거장 0%(지점 없음)') && !a.includes('토르바') && b.includes('5.5%') && !b.includes('고리') && F.every((f) => say(f, {}) === '') && say(F[0], { pl_hit: V.name }).includes(V.name) && say(F[1], { rv_at: TV.name }).includes(TV.rival) && !/빚|소지금|보너스/.test(F.join()), a];
  });
  turnNo = keep;
}

console.log('━━ 🧩 맞물림 (rev 60) ━━');
{
  const keep = turnNo, Z = Q0(), [A, B2] = PEOPLE, block = (v) => String(turn(Z, fresh(Z, v)).send.promptBlock);
  check('손본 시설 — 올린 시설이 현황에 늘 실린다(밭 · 목장 · 가공실 · 배양조는 [공장] 줄에 따로 있다). 하나도 안 올렸으면 줄이 없다', () => {
    const a = block({ upg_bath: 2, upg_lounge: 3, upg_field: 1 }), b = block({}), all = look(Z, fresh(Z, Object.fromEntries(Z.vars.filter((v) => /^upg_/.test(v.id)).map((v) => [v.id, v.max]))), 'works_say').split(' · ');
    return [a.includes('손본 시설') && a.includes('욕실 2 · 휴게실 3') && !/손본 시설[^\n]*밭/.test(a) && !b.includes('손본 시설') && all.length === 11 && !/undefined|NaN/.test(a), J([(a.match(/손본 시설[^\n]*/) || [''])[0], all])];
  });
  check('송년회 — 한 해의 기록 여섯 칸이 시상의 첫 장면에 간다. 0인 칸과 기록이 없는 사람은 빠진다', () => {
    const st = fresh(Z, { [`${A.id}_in`]: true, [`${B2.id}_in`]: true, [`${A.id}_y_work`]: 200, [`${A.id}_y_talk`]: 50, [`${A.id}_y_date`]: 3 }), book = look(Z, st, 'ye_book'), both = look(Z, withVars(st, { [`${B2.id}_y_cast`]: 7 }), 'ye_book'), d = Z.directives.find((x) => x.id === 'yearend').text;
    return [book === `${A.name} — 일한 날 200 · 매니저와 이야기한 날 50 · 데이트한 날 3` && both === `${book} / ${B2.name} — 방송에 나온 날 7` && look(Z, fresh(Z), 'ye_book') === '' && d.includes('ye_book') && d.indexOf('ye_book') < d.indexOf('송년회의 밤'), J([book, both])];
  });
  turnNo = keep;
}

console.log('━━ 🔓 차례로 열리는 앱 (rev 62) ━━');
{
  const keep = turnNo, UN = require('./unlock'), U = T.unlock, Z = Q0(), V = SC.require('party'), party = SC.require('party'), A = PEOPLE[0];
  const TOP = new Set(Z.party.tabs.filter((t) => !t.under).map((t) => t.id)), BASE = ['crew', 'talk', 'cook', 'field', 'shop', 'mail', 'market', 'store', 'help'];
  const apps = (st) => V.partyView(Z, st, { actionStates: [] }).tabs.map((t) => t.id).filter((id) => TOP.has(id));
  const same = (a, b) => J([...a].sort()) === J([...b].sort()), names = (list) => list.map((a) => a.label).join(' · '), at = (n) => names(UN.APPS.filter((a) => a.at === n));
  const first = () => turn(Z, arrive(Z)).state;   // 첫 응답이 끝난 4월 1일 — 여기서 seq_on이 켜진다
  const coop = (st) => st.msgr.rooms.find((r) => r.key === 'coop').msgs.map((m) => m.title || '');
  const NEW = (v = {}) => withVars(fresh(Z), { seq_on: true, ...v });   // 차례로 여는 판의 첫 월요일

  check('차례로 — 첫 화면에는 시작 설정과 꼭 쓰는 아홉 개만 있다. 첫 응답 뒤에도 그 아홉이고, 하던 판은 다 열려 있다', () => {
    const a = apps(arrive(Z)), b = apps(first()), old = apps(fresh(Z)), shut = UN.APPS.filter((x) => TOP.has(x.id)).map((x) => x.id);
    return [same(a, ['begin', ...BASE]) && same(b, BASE) && shut.every((id) => old.includes(id)) && old.length === BASE.length + shut.length && !!look(Z, first(), 'seq') && !look(Z, fresh(Z), 'seq') && !look(Z, fresh(Z), 'apps_new'), J([a, b, old.length])];
  });
  check('차례로 — 첫 월요일에 넷, 화요일에 둘, 첫 장터 날에 넷이 열린다. 그날 하루만 🆕가 뜨고 협동조합이 톡으로 알린다', () => {
    let st = first(); const sts = [st];
    for (let i = 0; i < 8; i++) { st = turn(Z, st, { arm: ['sleep'] }).state; sts.push(st); }
    const days = sts.map((x) => look(Z, x, 'apps_new')), all = days.flatMap((d) => (d ? d.split(' · ') : [])), mon = screen(Z, sts[U.first]), sun = apps(sts[U.market]), titles = coop(st);
    return [days[0] === '' && days[U.first] === at(U.first) && days[U.out] === at(U.out) && days[U.market].includes(at(U.market)) && new Set(all).size === all.length
      && mon.includes('🆕 새 앱이 열렸다 — ' + at(U.first)) && screen(Z, sts[0]).includes('🔓 다른 앱은 때가 되면 열린다') && !mon.includes('🔓 다른 앱은') && !screen(Z, sts[U.first + 2]).includes(at(U.first)) && ['works', 'tank', 'sky', 'cal'].every((id) => sun.includes(id) && !apps(sts[U.market - 1]).includes(id))
      && titles.filter((t) => /^현장 단말 · 앱 \d개 추가$/.test(t)).length === 2 && titles.includes('첫 장터 날 · 앱 4개 추가') && !/[{}]|undefined/.test(days.join()), J([days, titles])];
  });
  check('차례로 — 닫힌 앱으로 가는 할 일은 안 뜨고, 열린 뒤에 뜬다. 게임 방법 맨 위 판에 여는 법이 다 적혀 있다', () => {
    const rich = { credits: 9000, wk_start: 9000 }, shut = screen(Z, withVars(first(), rich)), open = screen(Z, sunday(Z, { ...rich, seq_on: true, fame: 40 })), help = screen(Z, first(), 'help'), old = screen(Z, fresh(Z), 'help');
    return [!shut.includes('밀브룩에 투자할 수 있다') && !shut.includes('새 식구를 키울 돈') && open.includes('밀브룩에 투자할 수 있다') && open.includes('새 식구를 키울 돈')
      && help.includes('차례로 열리는 앱') && UN.APPS.every((a) => help.includes(a.label)) && help.includes('🔒 [상점]에서 방송 세트를 들이면') && help.includes('🔒 4월 2일 월요일 아침') && help.includes('🔒 4월 8일 일요일 아침') && help.includes('「' + T.fame.names[U.town] + '」에 올라')
      && help.includes('🔒 빚을 다 갚고') && old.includes('이 판은 앱이 모두 열려 있다') && !/[{}]|undefined|NaN/.test(help + old), J([(help.match(/차례로 열리는 앱.{0,160}/) || [''])[0]])];
  });
  check('방송 세트 — 사면 이튿날 아침 택배로 오고 방송 앱이 열린다. 값은 시설처럼 난이도를 탄다. 한 번만 산다', () => {
    const before = NEW({ credits: 1000 }), buy = party.applyUpgrade(Z, before, 'way_kit'), bought = withVars(before, buy.changes), again = party.applyUpgrade(Z, bought, 'way_kit'), next = turn(Z, bought, { arm: ['sleep'] }), v = next.state.vars;
    const cost = (d) => 1000 - party.applyUpgrade(Z, NEW({ credits: 1000, difficulty: d }), 'way_kit').changes.credits, oldBuy = party.applyUpgrade(Z, fresh(Z, { credits: 1000 }), 'way_kit'), day3 = turn(Z, next.state, { arm: ['sleep'] }).state;
    return [buy.ok && bought.vars.credits === 1000 - U.kit && !again.ok && !apps(bought).includes('cast') && v.it_kit === 1 && v.way_kit === 0 && String(v.parcel).includes('방송 세트') && apps(next.state).includes('cast')
      && look(Z, next.state, 'apps_new').includes('방송') && !look(Z, day3, 'apps_new').includes('방송') && cost('평화') === T.priced(U.kit, 0.8) && cost('지옥') === U.kit * 2 && !oldBuy.ok, J([buy.changes, v.parcel, cost('평화'), cost('지옥'), again.reason || again.blocked])];
  });
  check('방송 세트 — 없으면 홍보를 맡겨도 구독자가 안 늘고 빨간 줄로 알린다. 스스로 켜는 방송도 없고, 현황에 장비가 없다고 간다', () => {
    const job = { [A.id + '_job']: '홍보', [A.id + '_rest']: '0일', [A.id + '_mood']: 90 }, none = NEW(job), have = NEW({ ...job, it_kit: 1 }), n1 = turn(Z, none, { arm: ['sleep'] }), n2 = turn(Z, have, { arm: ['sleep'] });
    const free = (v) => { let s = NEW({ [A.id + '_mood']: 95, ...v }), hit = 0; for (let i = 0; i < 14; i++) { s = turn(Z, s, { arm: ['sleep'] }).state; if (s.vars.free_who) hit++; s = withVars(s, { [A.id + '_mood']: 95, [A.id + '_cond']: 90, feed: 50 }); } return hit; };
    const block = String(turn(Z, none).send.promptBlock), block2 = String(turn(Z, have).send.promptBlock), home = screen(Z, none), crew = screen(Z, none, 'crew');
    return [n1.state.vars.subs === 0 && n2.state.vars.subs > 0 && look(Z, none, 'promo_idle') === A.name && look(Z, have, 'promo_idle') === '' && home.includes('홍보 담당인데 방송 세트가 없다') && !screen(Z, have).includes('홍보 담당인데')
      && free({}) === 0 && free({ it_kit: 1 }) > 0 && block.includes('방송 장비가 아직 없다') && !block2.includes('방송 장비가 아직 없다') && !block.includes('홍보 담당 ' + A.name) && !String(turn(Z, fresh(Z)).send.promptBlock).includes('방송 장비가 아직 없다'), J([n1.state.vars.subs, n2.state.vars.subs, free({}), free({ it_kit: 1 })])];
  });
  check('밀브룩 — 등급이 오르면 투자 제안이 온다: 톡 한 통 · 제안서 한 장 · AI에게 한 줄. 그때부터 밀브룩 앱이 열린다', () => {
    const need = T.fame.at[U.town], low = turn(Z, NEW({ fame: need - 1 })).state, t = turn(Z, withVars(low, { fame: need })), st = t.state, next = turn(Z, st, { arm: ['sleep'] }), papers = [...(st.papers.now || []), ...(st.papers.wait || [])].map((x) => x.id);
    const said = String(next.send.promptBlock), can = (s) => party.applyUpgrade(Z, withVars(sunday(Z, { seq_on: true, credits: 9000, wk_start: 9000 }), s), 'town_nature').ok;
    return [!apps(low).includes('town') && apps(st).includes('town') && coop(st).includes('밀브룩의 투자 제안') && papers.includes('town_offer') && said.includes('투자 제안서를 보내왔다') && String(turn(Z, low).send.promptBlock).includes('밀브룩 투자: 아직 제안이 없다')
      && !said.includes('밀브룩 투자: 아직 제안이 없다') && can({ fame: need }) && look(Z, st, 'apps_new').includes('밀브룩') && !coop(turn(Z, fresh(Z, { fame: need })).state).includes('밀브룩의 투자 제안'), J([coop(st), papers])];
  });
  check('차례로 — 가공실은 지으면, 숙련도는 처음 오르면, 서약 탭은 상애가 되면, 편지함은 내 생일의 편지를 받으면 열린다', () => {
    const ids = (st) => V.partyView(Z, st, { actionStates: [] }).tabs.map((t) => t.id), sk = A.id + '_sk_' + Object.values(GOODS)[0].v, base = NEW({ time_epoch: fresh(Z).vars.time_epoch + 7 * 1440 });
    const flip = (id, v) => !ids(base).includes(id) && ids(withVars(base, v)).includes(id);
    return [flip('craft', { upg_craft: 1 }) && flip('skill', { [sk]: 999 }) && flip('vow', { [A.id + '_bond']: 4 }) && flip('letters', { my_seen: 2187 }), J([look(Z, withVars(base, { [sk]: 999 }), A.id + '_ranks'), look(Z, withVars(base, { [A.id + '_bond']: 4 }), 'vow_cand')])];
  });
  turnNo = keep;
}

console.log('━━ 📅 요일별 배정 (rev 66) ━━');
{
  const keep = turnNo, Q = quiet(), A = PEOPLE[0].id, v = (k) => A + '_' + k, { EPOCH_KEY } = SC.require('time'), START = fresh(Q).vars[EPOCH_KEY], FULL = { bean: 20, beet: 20, veg: 20, egg: 20, meat: 20, feed: 60, upg_kitchen: 3 };
  const MON = (n = 0, vars = {}) => fresh(Q, { ...FULL, ...MILD, day_seen: '', [v('cond')]: 100, [v('mood')]: 80, [v('rest')]: '2일', [EPOCH_KEY]: START + n * 7 * 1440, ...vars });   // n번째 주의 월요일 아침 (첫 주 = 4월 2일)
  const strip = (st) => Object.fromEntries(engine.weekPanel(Q, st).map((d) => [d.day, d.text])), sleep = (st) => turn(Q, st, { arm: ['sleep'] }).state;
  check('요일별 배정 — 그날만 다른 일을 하고, 숙련도와 상급 확률도 그날 하는 일로 잰다. 안 적은 날은 담당대로', () => {
    const SKY = { [v('job')]: '우유', [v('sk_milk')]: 9999, [v('sk_honey')]: 0 }, plain = MON(0, SKY), one = MON(0, { ...SKY, [v('week')]: ['월:꿀', '수:술'] }), a = sleep(plain).vars, b = sleep(one), c = sleep(b), d = sleep(c);
    return [look(Q, plain, v('skill')) === 'S' && look(Q, one, v('skill')) === 'F' && look(Q, one, v('hi')) < look(Q, plain, v('hi')) && a[v('did')] === '우유' && b.vars[v('did')] === '꿀' && b.vars.honey > 0 && b.vars[v('sk_honey')] > 0 && c.vars[v('did')] === '우유' && d.vars[v('did')] === '술',
      J([look(Q, plain, v('hi')), look(Q, one, v('hi')), a[v('did')], b.vars[v('did')], c.vars[v('did')], d.vars[v('did')]])];
  });
  check('요일별 배정 — 요리에 맞춰 두고 ⏩로 건너뛰어도 하루씩 넘긴 것과 같은 일을 한다', () => {
    const MENU = { menu_1: '콩 스튜', menu_2: '계란찜', menu_3: '콩 스튜', menu_4: '계란찜', menu_5: '콩 스튜', menu_6: '계란찜' }, up = (n, g) => DISHES.find(([k]) => k === n)[1].up[g] || 0, FIT = ['월:우유', '화:꿀', '수:우유', '목:꿀', '금:우유', '토:꿀'];
    const made = (week, ff) => { let s = MON(0, { ...MENU, [v('week')]: week, [v('job')]: '우유' }); const did = []; if (ff) { const r = engine.armFastForward(Q, s, true); if (r.blocked) throw new Error(r.blocked); const t = turn(Q, r.state); return { said: String(t.send.promptBlock), v: t.state.vars }; } for (let i = 0; i < 6; i++) { s = sleep(s); did.push(s.vars[v('did')]); } return { did, v: s.vars }; };
    const day = made(FIT), skip = made(FIT, true), line = (d, g) => skip.said.split('\n').some((l) => l.startsWith('[' + d) && l.includes(PEOPLE[0].name + ' ' + g));
    return [up('콩 스튜', '우유') > 0 && up('계란찜', '꿀') > 0 && J(day.did) === J(['우유', '꿀', '우유', '꿀', '우유', '꿀']) && line('화', '꿀') && line('수', '우유') && line('토', '꿀') && skip.v.honey > 0 && skip.v.milk > 0, J([day.did, skip.v.milk, skip.v.honey])];
  });
  check('배정 화면 맨 위 — 요일마다 요리와 늘리는 품목, 명절이면 쉬는 날. 재료가 모자라면 ⚠', () => {
    const a = strip(MON(1, { menu_1: '콩 스튜', menu_2: EMPTY })), sun = strip(turn(Q, nights(Q, MON(0), 6)).state), thu = strip(MON(1, { [EPOCH_KEY]: START + 10 * 1440 })), none = strip(MON(1, { bean: 0, menu_1: '콩 스튜' })), over = strip(MON(1, { over: true }));
    return [a.월 === '콩 스튜 · 우유 +' + DISHES.find(([k]) => k === '콩 스튜')[1].up.우유 && a.화 === PLAIN && a.목 === '🎌 항해자의 날 — 쉬는 날' && sun.목 === a.목 && /^\S+ 항해자의 날 — 쉬는 날$/.test(thu.목) && !thu.수.includes('모자람') && none.월 === '⚠ 콩 스튜 — 재료가 모자람' && !over.목.includes('쉬는 날') && !/[{}]|undefined/.test([a, sun, thu].flatMap(Object.values).join()), J([a, sun.목, thu.목, thu.수, none.월, over.목])];
  });
  check('식단 — 요일마다 그날 맡긴 일이 보이고, 지난 날에는 안 보인다. 요일별로만 맡긴 품목도 이번 주에 만드는 것으로 친다', () => {
    const P = SC.require('party'), say = (st) => P.partyView(Q, st, { actionStates: [] }).tabs.find((t) => t.id === 'cook').slots.map((x) => x.say), a = say(MON(0, { [v('job')]: '우유', [v('week')]: ['화:꿀'] })), b = say(MON(0, { [v('job')]: '우유', [v('week')]: ['화:꿀'], [EPOCH_KEY]: START + 2 * 1440 }));
    const on = (w) => ['on_milk', 'on_honey', 'on_any'].map((k) => look(Q, MON(0, { [v('job')]: '우유', [v('week')]: w }), k));
    return [a[0].endsWith(' — 그날 우유') && a[1].endsWith(' — 그날 꿀') && a[2].endsWith(' — 그날은 다 쉰다') && say(MON(1)).at(3).endsWith(' — 그날은 쉬는 날') && b[0] === '지남' && !b[1].includes('그날') && J([on([]), on(['화:꿀'])]) === J([[1, 0, 1], [1, 1, 2]]), J([a, b[0], on(['화:꿀'])])];
  });
  check('쉬는 날 — 홈의 할 일과 [같이 일하기]가 명절 이름과 특근을 알려 준다. 특근을 켜면 둘 다 사라진다', () => {
    const at = { day_seen: '', [EPOCH_KEY]: START + 10 * 1440 }, off = MON(1, at), on = MON(1, { ...at, over: true }), fri = MON(1, { ...at, [EPOCH_KEY]: START + 11 * 1440 }), why = look(Q, off, 'pair_why');
    return [why.includes('항해자의 날') && why.includes('휴일 특근') && engine.lockReason(Q, off, Q.actions.find((a) => a.id === 'pair_go').when) === why && screen(Q, off).includes('오늘은 항해자의 날') && !screen(Q, on).includes('오늘은 항해자의 날') && !screen(Q, fri).includes('다 같이 쉬는 날') && look(Q, on, 'pair_why') === '' && look(Q, fri, 'pair_why') === '', J([why, look(Q, on, 'pair_why'), look(Q, fri, 'pair_why')])];
  });
  turnNo = keep;
}

console.log('━━ 🚀 행성 여행 ━━');
{
  const keep = turnNo, VY = require('./voyage'), PL = require('./planet'), { evaluate } = SC.require('expr'), { EPOCH_KEY } = SC.require('time'), { mapView } = SC.require('map'), vn = SC.require('vn'), V = T.voyage, P = VY.PLACES, [VD, RG, TV, LN, CR] = P, [A, B2] = DUO, prompt = (t) => String(t.send.promptBlock);
  const calm = (bot) => { const q = JSON.parse(J(bot)); delete q.rules.randomEvents; q.rules.events = q.rules.events.filter((e) => /^(vy_|tie_seen$|date_end$)/.test(e.id)); return q; }, Z = calm(TWO), Y = calm(S), [, , C3, D4] = PEOPLE;   // Y — 식구가 여럿인 판
  const later = (s, min) => { const x = JSON.parse(J(s)); x.vars[EPOCH_KEY] += min; return x; }, hour = (s) => look(Z, s, 'hour');
  // 완납 뒤의 월요일 아침 — 벨드라와 정거장이 20%를 채웠다
  const OPEN = { debt: 0, pl_on: true, pl_wait: 99, scn_idx: 5, story_day: 1, credits: 60000, wk_start: 60000, interest_paid: true, owed: 0, feed: 90, order_good: '우유', order_left: 0, sh_veldra: 40, br_veldra: 1, sh_ring: 44, br_ring: 2, a_in: true, b_in: true, a_cond: 60, b_cond: 60, a_mood: 40, b_mood: 40, a_int: 20, b_int: 20, a_rest: '0일', b_rest: '0일', a_job: '우유', b_job: '꿀', weather: '맑음', temp: 20, visit_kind: 0, visit_who: '', day_seen: '', ...menu() };
  const MON = (v = {}) => withVars(fresh(Z), { ...OPEN, ...v }), go = (v = {}, more = {}) => turn(Z, MON({ vy_who: A.name, vy_to: VD.name, ...v }), { arm: ['vy_go'], ...more }), why = (v = {}) => look(Z, MON({ vy_who: A.name, vy_to: VD.name, ...v }), 'vy_why');

  check('여행 — 다섯 곳. 내리는 곳과 그림 낱말이 안 겹치고, 거기서 있는 일은 셋씩이고 짧다. 날씨 · 계절 · 시각이나 둘이라는 말이 없다', () => {
    const tales = P.flatMap((p) => p.tales), used = [...Object.keys(LOCATION_BG), ...TOWN.LIST.map((p) => p.name)], words = [...Object.values(LOCATION_BG), ...TOWN_WORDS], u = (l) => new Set(l).size === l.length;
    const bad = [...tales.filter((t) => t.length > 50 || /[{}\d]|비가|눈이 (?:와|내)|밤|아침|저녁|봄|여름|가을|겨울|둘이|아이/.test(t)), ...P.filter((p) => used.includes(p.at) || words.includes(p.w) || p.see.length > 130 || p.dusk.length > 80 || /[{}]/.test(p.see + p.dusk)).map((p) => p.at)];
    return [P.length === 5 && !bad.length && u(tales) && tales.length === 15 && u(P.map((p) => p.at)) && u(P.map((p) => p.w)) && P.every((p, i) => p.fare > 0 && (!i || p.fare > P[i - 1].fare)), J(bad)];
  });
  check('여행 — 둘이 떠난다: 뱃삯 두 사람 몫 · 친밀도 · 오후 한 시의 그곳. 그날의 일은 첫 장면에서만, 다른 식구는 정제소에 있다고 알린다', () => {
    const s0 = MON(), t = go(), p = prompt(t), v = t.state.vars, n = turn(Z, t.state), q = prompt(n), tale = look(Z, t.state, 'vy_tale');
    return [v.location === VD.at && v.credits === s0.vars.credits - VD.fare * 2 && v.wk_etc === (s0.vars.wk_etc || 0) - VD.fare * 2 && v.a_int === 20 + V.two.int && v.b_int === 20 && hour(t.state) === V.arrive && v.vy_who === VY.EMPTY && v.vs_veldra === 1 && p.includes('[여행 중]') && p.includes(tale) && p.includes(VD.see) && p.includes(VD.spots[0]) && !p.includes(VD.dusk) && p.includes(`${A.name}: 오늘 여행 중 — ${VD.name}`) && p.includes(`${B2.name}: 오늘 꿀`) && p.includes('정제소에서 평소대로 일하고') && q.includes('[여행 중]') && !q.includes(tale) && q.includes(`매니저가 직접 가 본 곳: ${VD.name}`) && !/undefined|NaN/.test(p + q), J([v.location, s0.vars.credits - v.credits, v.a_int, look(Z, t.state, 'clock'), tale])];
  });
  check('여행 — 밀브룩에 소형 우주항이 서 있으면 거기서 떠나고 뱃삯이 싸다(rev 60). 단추의 값 · 빠지는 돈 · 톡이 같은 값이다', () => {
    const s0 = MON(), a = go(), b = go({ town_industry: 5 }), pa = prompt(a), pb = prompt(b), n = Z.messenger.notices.find((x) => x.id === 'vy_low'), cost = (v) => look(Z, MON({ vy_who: A.name, vy_to: CR.name, ...v }), 'vy_cost');
    return [P.every((p) => p.low === Math.round(p.fare * (100 - V.port) / 100) && p.low < p.fare) && s0.vars.credits - a.state.vars.credits === VD.fare * 2 && s0.vars.credits - b.state.vars.credits === VD.low * 2 && b.state.vars.wk_etc === (s0.vars.wk_etc || 0) - VD.low * 2
      && pb.includes('밀브룩의 소형 우주항에서') && !pa.includes('밀브룩의 소형 우주항에서') && pa.includes('이웃 섹터의 이착륙장') && !pb.includes('이웃 섹터의 이착륙장') && !prompt(turn(Z, b.state)).includes('소형 우주항에서') && !/\{vy_/.test(pa + pb) && cost({}) === CR.fare * 2 && cost({ town_industry: 5 }) === CR.low * 2 && !!n && n.text.includes(`${V.port}%`) && !/undefined|NaN/.test(pa + pb), J([s0.vars.credits - a.state.vars.credits, s0.vars.credits - b.state.vars.credits, cost({}), cost({ town_industry: 5 })])];
  });
  check('여행 — 다른 행성은 단추로만 간다. 여행 중에는 보조가 장소를 못 옮기고, 물어보지도 않는다', () => {
    const at = (st, location) => turn(Z, st, { changes: { location } }).state.vars.location, ask = (st) => J(engine.buildAuxPrompt(Z, st, '글', '말', '')), home = MON(), away = go().state;
    const g = [P.map((p) => at(home, p.at)).every((x) => x === '숙소'), P.some((p) => ask(home).includes(p.at)), at(home, '부엌'), ['숙소', '창고', '광장', RG.at].map((x) => at(withVars(away, { town_life: 5 }), x)).every((x) => x === VD.at), /location/.test(ask(away)), /location/.test(ask(home))];
    return [J(g) === J([true, false, '부엌', true, false, true]), J(g)];
  });
  check('여행지의 밤 — 하루 마감을 누르면 그곳의 밤 열 시부터. 날도 정산도 그대로고, 다시 누르면 이튿날 아침 숙소다', () => {
    const d = go().state, a = turn(Z, d, { arm: ['sleep'] }), p = prompt(a), mid = turn(Z, a.state), z = turn(Z, mid.state, { arm: ['sleep'] }), q = prompt(z), n = turn(Z, z.state), E = (s) => look(Z, s, 'elapsed');
    return [hour(a.state) === V.night && E(a.state) === E(d) && a.state.vars.location === VD.at && a.state.vars.feed === d.vars.feed && p.includes('[여행지의 밤]') && p.includes(VD.dusk) && !p.includes('[하루 마감]') && prompt(mid).includes(VD.dusk) && E(z.state) === E(d) + 1 && z.state.vars.location === '숙소' && z.state.vars.vy_on === '' && q.includes('[돌아온 아침]') && q.includes(`${VD.name}에서 밤배를`) && !q.includes('[여행 중]') && !prompt(n).includes('[돌아온 아침]') && hour(z.state) === 7, J([look(Z, a.state, 'clock'), look(Z, z.state, 'clock'), z.state.vars.location])];
  });
  check('여행 — 간 사람만 그날 일을 쉬고 기분이 오른다. 남은 사람은 만든다. 사진 한 장과 지난 하루에 남는다', () => {
    const end = (st) => { let t = turn(Z, st, { arm: ['sleep'] }); if (hour(t.state) !== 7) t = turn(Z, t.state, { arm: ['sleep'] }); return t; }, z = end(go().state), v = z.state.vars, photo = z.send.state.papers.now.find((x) => x.id === 'voyage_photo'), again = end(go({ vs_veldra: 1, vd_veldra: '먼젓번' }).state).state.vars, home = end(MON({ a_rest: '3일' })).state.vars;
    return [v.a_did === '여행' && v.a_got === 0 && v.a_sk_milk === 0 && v.b_did === '꿀' && v.b_sk_honey > 0 && v.a_cond > 60 && v.a_mood - again.a_mood === V.first && again.a_mood > v.b_mood && look(Z, z.state, 'a_say') === `여행 · ${VD.name}` && photo?.title === VD.name && photo.photo.bg === `bg.${VD.w}.night.clear` && photo.photo.people.length === 1 && photo.photo.people[0][0].startsWith(A.key) && !!photo.note && /와|과/.test(photo.sub) && !z.send.state.papers.now.some((x) => x.id === 'date_photo') && home.a_did === '우유', J([v.a_did, v.b_did, v.a_mood, again.a_mood, v.b_mood, v.a_cond, look(Z, z.state, 'a_say'), photo?.photo.bg, photo?.sub])];
  });
  // 식구 넷이 깨어 있는 월요일
  const BOTH = (id) => ({ [`${id}_in`]: true, [`${id}_down`]: 0, [`${id}_cond`]: 60, [`${id}_mood`]: 40, [`${id}_int`]: 20, [`${id}_rest`]: '0일' }), MANY = (v = {}) => withVars(fresh(Y), { ...OPEN, ...BOTH('c'), ...BOTH('d'), c_job: '우유', d_job: '꿀', feed: 160, ...v }), depart = (v = {}) => turn(Y, MANY({ vy_who: A.name, vy_to: VD.name, ...v }), { arm: ['vy_go'] }), ints = (st) => ['a', 'b', 'c', 'd'].map((id) => st.vars[`${id}_int`] - 20).join(' ');
  check('여행 — 셋까지 골라 간다: 넷 몫의 뱃삯, 고른 사람만 오르고 쉰다. 그곳의 밤을 보내고, 사진과 도장에 모두 남는다', () => {
    const t = depart({ vy_who2: B2.name, vy_who3: C3.name }), p = prompt(t), v = t.state.vars, a = turn(Y, t.state, { arm: ['sleep'] }), z = turn(Y, a.state, { arm: ['sleep'] }), w = z.state.vars, photo = z.send.state.papers.now.find((x) => x.id === 'voyage_photo'), pair = depart({ vy_who2: D4.name });
    return [v.credits === 60000 - VD.fare * 4 && ints(t.state) === [V.few.int, V.few.int, V.few.int, 0].join(' ') && [v.vy_who, v.vy_who2, v.vy_who3].every((x) => x === VY.EMPTY) && p.includes(`매니저는 ${A.name} · ${B2.name} · ${C3.name}와 넷이서 ${VD.name}에 와 있다`) && p.includes('다른 식구는 정제소에서') && p.includes(`${C3.name}: 오늘 여행 중`) && !p.includes(`${D4.name}: 오늘 여행 중`) && hour(a.state) === V.night && a.state.vars.location === VD.at && prompt(a).includes('같이 온 사람들과 그 밤을') && hour(z.state) === 7 && w.location === '숙소' && prompt(z).includes(`${C3.name}와 넷이서 다녀온`) && prompt(z).includes('남아 있던 식구들') && ['a', 'b', 'c'].every((id) => w[`${id}_did`] === '여행') && w.d_did === '꿀' && photo.sub.endsWith(`${A.name} · ${B2.name} · ${C3.name}와`) && photo.photo.people.length === 3 && v.vd_veldra.endsWith(`${A.name} · ${B2.name} · ${C3.name}`)
      && pair.state.vars.credits === 60000 - VD.fare * 3 && ints(pair.state) === [V.few.int, 0, 0, V.few.int].join(' ') && prompt(pair).includes(`${D4.name}과 셋이서`) && ![p, prompt(a), prompt(z), prompt(pair)].some((x) => /undefined|NaN/.test(x)), J([60000 - v.credits, ints(t.state), p.match(/매니저는 [^{}]{0,60}와 있다/)?.[0], look(Y, a.state, 'clock'), w.a_did, w.d_did, photo?.sub, photo?.photo.people.length, v.vd_veldra, ints(pair.state)])];
  });
  check('여행 — 오르는 것은 고른 방법이 아니라 간 사람 수로 정한다: 하나 > 둘셋 > 넷부터. 식구가 셋이면 다 같이도 골라 간 것과 같다', () => {
    const all4 = depart({ vy_who: VY.ALL }), all3 = depart({ vy_who: VY.ALL, d_in: false }), three = depart({ vy_who2: B2.name, vy_who3: C3.name, d_in: false }), mood = (t) => look(Y, t.state, 'vy_mood'), night = (t) => hour(turn(Y, t.state, { arm: ['sleep'] }).state);
    return [V.two.mood > V.few.mood && V.few.mood > V.all.mood && V.two.int > V.few.int && V.few.int > V.all.int && ints(all4.state) === Array(4).fill(V.all.int).join(' ') && mood(all4) === V.all.mood + V.first && night(all4) === 7 && ints(all3.state) === ints(three.state) && mood(all3) === mood(three) && mood(three) === V.few.mood + V.first && night(all3) === V.night && night(three) === V.night && all3.state.vars.credits === three.state.vars.credits && prompt(all3).includes('정제소 식구들과 다 같이')
      && !prompt(three).includes('다른 식구는 정제소에서') && prompt(three).includes('같이 온 사람은 현황에') && !prompt(turn(Y, turn(Y, three.state, { arm: ['sleep'] }).state, { arm: ['sleep'] })).includes('남아 있던 식구들'), J([ints(all4.state), ints(all3.state), ints(three.state), mood(all4), mood(all3), night(all4), night(all3)])];
  });
  check('여행 — 칸이 셋: 앞 칸을 골라야 다음 칸이 보이고, 고른 사람은 다른 칸에서 잠긴다. 남은 값은 안 센다', () => {
    const at = (v, slot) => screen(Y, MANY({ vy_who: VY.EMPTY, vy_to: VD.name, ...v }), 'voyage', slot), W = (v, k = 'vy_why') => look(Y, MANY({ vy_who: A.name, vy_to: VD.name, ...v }), k), has = (x) => [x.includes('또 누구와'), x.includes('한 사람 더')].join();
    const g = [has(at({})), has(at({ vy_who: VY.ALL, vy_who2: B2.name, vy_who3: C3.name })), has(at({ vy_who: A.name })), has(at({ vy_who: A.name, vy_who2: B2.name })), has(at({ vy_who: A.name, vy_who3: C3.name })), has(at({ vy_who: A.name, b_in: false, c_in: false, d_in: false }))], pick = at({ vy_who: A.name, vy_who2: B2.name }, 'vy_who3'), app = at({ vy_who: A.name, vy_who2: B2.name });
    const n = [W({ vy_who3: C3.name }, 'vy_count'), W({ vy_who: VY.ALL, vy_who2: B2.name }, 'vy_count'), W({ vy_who2: B2.name }, 'vy_count'), W({ vy_who2: B2.name, vy_who3: C3.name }, 'vy_cost') / VD.fare], w = [W({ vy_who2: B2.name, vy_who3: C3.name }), W({ vy_who2: A.name }), W({ vy_who2: B2.name, vy_who3: B2.name }), W({ vy_who2: B2.name, vy_who3: A.name }), W({ vy_who2: B2.name, b_down: 1 }), W({ vy_who2: B2.name, bond_ask: A.name }), W({ bond_ask: A.name }), W({ vy_who2: B2.name, credits: VD.fare * 3 - 1 })];
    return [J(g) === J(['false,false', 'false,false', 'true,false', 'true,true', 'true,false', 'false,false']) && (pick.match(/이미 골랐다/g) || []).length === 2 && app.includes(`${A.name} · ${B2.name} → ${VD.name}`) && app.includes('셋이서 간다') && app.includes(`모두 기분 +${V.few.mood} · 친밀도 +${V.few.int}`) && ![pick, app].some((x) => /undefined|NaN|[{}]/.test(x)) && J(n) === J([1, 4, 2, 4]) && w[0] === '' && [1, 2, 3].every((i) => w[i].includes('두 번')) && w[4] === `${B2.name}는 쉬어야 한다` && w[5].includes(`${A.name}의 이야기`) && w[6] === '' && w[7].includes('모자란다'), J([g, n, w, app.slice(-700)])];
  });
  check('여행 — 여럿이 간 것은 둘만의 약속을 지킨 것도, 샘낼 일도 아니다. 같이 간 사람과는 그 자리에서 서약하고 둘이 이야기할 수 있다', () => {
    const t = depart({ vy_who2: B2.name, pledge: A.name, pledge_left: 5, free_who: B2.name }), v = t.state.vars, near = S.bonds.people.slice(0, 4).map((p) => !!evaluate(p.ready, engine.makeLookup(S, { ...v, vy_new: false }), null)), vow = (id, name) => look(S, withVars(t.state, { vow_who: name, [`${id}_bond`]: 4, [`${id}_int`]: 100, it_ring: 1 }), 'vow_why'), other = depart({ vy_who2: B2.name, free_who: C3.name }).state.vars.free_who;
    return [v.pledge === A.name && v.pledges === 0 && v.fav_who === '' && !prompt(t).includes('[지킨 약속]') && v.free_who === '' && other === C3.name && J(near) === '[true,true,false,false]' && !vow('b', B2.name).includes('여행 중') && vow('c', C3.name).includes('여행 중'), J([v.pledge, v.fav_who, v.free_who, other, near, vow('b', B2.name), vow('c', C3.name)])];
  });
  check('여행 — 다 같이: 간 사람 수만큼 뱃삯, 모두 쉬고, 넷부터는 하루 마감 한 번에 돌아온다. 쓰러진 사람은 두고 간다', () => {
    const s = MANY({ vy_who: VY.ALL, vy_to: RG.name }), t = turn(Y, s, { arm: ['vy_go'] }), z = turn(Y, t.state, { arm: ['sleep'] }), v = z.state.vars, photo = z.send.state.papers.now.find((x) => x.id === 'voyage_photo'), THREE3 = withVars(fresh(S), { ...OPEN, c_in: true, c_down: 2, vy_who: VY.ALL, vy_to: RG.name });
    return [t.state.vars.credits === 60000 - RG.fare * 5 && t.state.vars.a_int === 20 + V.all.int && t.state.vars.b_int === 20 + V.all.int && prompt(t).includes('정제소 식구들과 다 같이') && prompt(t).includes('같이 온 사람은') && hour(z.state) === 7 && v.a_did === '여행' && v.b_did === '여행' && v.a_mood === v.b_mood && photo.sub.endsWith('다 같이') && photo.photo.bg === `bg.${RG.w}.day.clear` && photo.photo.people.length >= 3 && look(S, THREE3, 'vy_cost') === RG.fare * 3 && look(S, withVars(THREE3, { b_down: 1 }), 'vy_why').includes('둘은 되어야'), J([60000 - t.state.vars.credits, v.a_mood, v.b_mood, photo?.sub, look(S, THREE3, 'vy_cost')])];
  });
  check('여행 — 먼저 돌아오기: 정제소의 저녁으로 온다. 뱃삯과 쉬는 것은 그대로고, 그 뒤로는 보통 저녁이다', () => {
    const d = go().state, h = turn(Z, d, { arm: ['vy_home'] }), v = h.state.vars, p = prompt(h), z = turn(Z, h.state, { arm: ['sleep'] });
    return [v.location === '진입로' && hour(h.state) === V.home && v.vy_on === '' && v.vy_day === VD.name && v.credits === d.vars.credits && p.includes('[귀환]') && !p.includes('[여행 중]') && p.includes(`${A.name}: 오늘 여행을 다녀옴`) && look(Z, h.state, 'pair_why') !== '' && look(Z, withVars(h.state, { date_who: B2.name, b_bond: 2 }), 'date_why').includes('간 날이다') && turn(Z, h.state, { changes: { location: '부엌' } }).state.vars.location === '부엌' && hour(z.state) === 7 && z.state.vars.a_did === '여행' && !prompt(z).includes('[돌아온 아침]'), J([v.location, look(Z, h.state, 'clock'), z.state.vars.a_did])];
  });
  check('여행 — 못 가는 까닭을 말한다. 한 주에 한 번, 일요일 밤에 다시 열린다', () => {
    const g = [why(), why({ vy_who: VY.EMPTY }), why({ vy_week: true }), why({ vy_to: TV.name }), why({ vy_to: RG.name, credits: 2999 }), why({ a_down: 1 }), why({ grow_who: A.name, grow_left: 2 }), why({ b_in: false, vy_who: VY.ALL }), why({ cast_on: true }), why({ date_day: B2.name }), why({ pair_day: B2.name }), why({ bond_ask: B2.name }), why({ location: '마을 중심가' }), why({ relief_owed: 50 }), why({ storm_on: true }), why({ fest: true }), look(Z, later(MON({ vy_who: A.name }), 5 * 60), 'vy_why'), look(Z, sunday(Z, { ...OPEN, vy_who: A.name }), 'vy_why')];
    const say = ['고른다', '한 주에 한 번', '20%를 채운', '뱃삯이 모자란다', '쉬어야', '쉬어야', '둘은 되어야', '방송', '데이트', '벌써 시작', `${B2.name}의 이야기`, '돌아가야', '외상', '폭우', '축제', '정오 전', '일요일'], miss = say.filter((w, i) => !g[i + 1].includes(w));
    let s = go().state; const open = []; for (let i = 0; i < 9; i++) { s = turn(Z, withVars(s, { visit_kind: 0, visit_who: '' }), { arm: ['sleep'] }).state; if (hour(s) === 7) open.push(look(Z, s, 'weekday') + (s.vars.vy_week ? 0 : 1)); }
    return [g[0] === '' && !miss.length && open.slice(0, 7).join(' ') === '화0 수0 목0 금0 토0 일0 월1', J([g[0], miss, open])];
  });
  check('여행 — 생일 · 송년회 · 축제가 있는 날에는 안 떠난다. 휴일에는 갈 수 있다', () => {
    const at = (m, d, y = 2188) => { const s = MON({ vy_who: A.name, a_birth: '2187-4-1', b_birth: '2187-5-9', my_birth: '', ye_seen: y - 1, day_seen: 'x' }); s.vars[EPOCH_KEY] = (Date.UTC(y, m - 1, d, 8) - Date.UTC(2187, 3, 1, 8)) / 60000 + engine.initState(Z).vars[EPOCH_KEY]; return s; }, say = (s) => [look(Z, s, 'weekday'), look(Z, s, 'day_kind'), look(Z, s, 'vy_why')];
    const b = say(at(5, 9)), y = say(at(12, 31)), f = say(at(6, 21)), h = say(at(10, 4)), mine = look(Z, withVars(at(5, 12), { my_birth: '5-12' }), 'vy_why');
    return [b[2].includes('모이기로') && y[2].includes('모이기로') && f[1] === 'festival' && f[2].includes('축제') && h[1] === 'holiday' && h[2] === '' && mine.includes('붙잡는다'), J([b, y, f, h, mine])];
  });
  check('여행 중에는 정제소의 일이 안 끼어든다 — 랜덤 사건 · 막 · 파티 · 방문 노크 · 방송 · 같이 일하기 · 남은 식구와의 둘만의 장면', () => {
    const d = withVars(go().state, { visit_kind: 2, visit_who: B2.name, b_bond: 3, a_bond: 3, re_gauge: 99, re_gauge_folk: 99 }), L = (k) => look(Z, d, k), rnd = TWO.rules.randomEvents.table.filter((e) => evaluate(e.when, engine.makeLookup(TWO, { ...d.vars, liquor: 9, liquor_val: 90, bean: 30, honey: 9, honey_val: 90, a_mood: 10 }), null)).map((e) => e.id);
    const night = turn(Z, d, { arm: ['sleep'] }), z = turn(Z, night.state, { arm: ['sleep'] }), ready = TWO.bonds.people.map((p) => !!evaluate(p.ready, engine.makeLookup(TWO, d.vars), null));
    return [L('away') && !L('story_calm') && !L('party_at') && L('pair_why') !== '' && L('date_why') !== '' && !canDo(Z, d, 'cast_go') && !rnd.length && night.state.vars.location === VD.at && z.state.vars.location === '숙소' && hour(z.state) === 7 && z.state.vars.knocks === 0 && J(ready) === '[true,false]' && look(TWO, withVars(d, { vow_who: B2.name, b_bond: 4, b_int: 100, it_ring: 1 }), 'vow_why').includes('여행 중'), J([L('pair_why'), L('date_why'), rnd, ready, z.state.vars.knocks])];
  });
  check('여행과 약속 — 둘이 가면 나들이 약속을 지킨 것이고, 다른 식구가 샘을 낼 수 있다. 다 같이 간 것은 둘 다 아니다', () => {
    const VOW = { pledge: A.name, pledge_left: 5 }, a = go(VOW), b = go({ ...VOW, vy_who: VY.ALL }), kept = prompt(a);
    return [a.state.vars.pledge === '' && a.state.vars.pledges === 1 && a.state.vars.fav_who === A.name && a.state.vars.fav_at === VD.name && kept.includes('[지킨 약속]') && kept.includes(`${A.name}${iga2(A.name).slice(-1) === '이' ? '은' : '는'} 그것을`) && b.state.vars.pledge === A.name && b.state.vars.pledges === 0 && b.state.vars.fav_who === '', J([a.state.vars.fav_who, b.state.vars.fav_who, b.state.vars.pledge])];
  });
  check('여행 수첩 — 처음 간 날과 같이 간 사람이 도장으로 남고, 두 번째부터는 횟수만 는다. 앱에 이상한 글자가 없다', () => {
    const d = go().state, m = d.vars.vd_veldra, two = turn(Z, withVars(MON(), { ...Object.fromEntries(Object.entries(d.vars).filter(([k]) => /^v[sd]_/.test(k))), vy_who: B2.name, vy_to: VD.name }), { arm: ['vy_go'] }).state, app = screen(Z, MON({ vy_who: A.name }), 'voyage', 'vy_to'), pick = screen(Z, MON(), 'voyage', 'vy_who'), on = screen(Z, d, 'voyage'), home = screen(Z, MON()), out = screen(Z, d), tue = screen(Z, later(MON(), 1440));
    return [m === `2187년 4월 2일 · ${A.name}` && two.vars.vd_veldra === m && two.vars.vs_veldra === 2 && app.includes('여행 수첩 — 0 / 10') && app.includes('🔒 점유율 20%부터') && app.includes('한 사람 왕복 1,500cr') && app.includes('매니저까지 1,000cr') && app.includes('1,000cr에 떠나기') && pick.includes('갈 수 있는 식구 2명') && on.includes(m) && on.includes('먼저 돌아오기') && !on.includes('어디로') && home.includes(`${VD.name}에 아직 안 가 봤다 — 둘이 1,000cr`) && !tue.includes('아직 안 가 봤다 — 둘이') && out.includes('그곳의 밤부터') && ![app, pick, on, home, out].some((x) => /undefined|NaN|[{}]/.test(x)), app.slice(0, 900) + ' ／ ' + on.slice(0, 500)];
  });
  check('여행 — 빨리 가기를 걸어도, 글이 하루를 넘겨도 그날로 끝난다', () => {
    const d = withVars(go({ a_cond: 100, b_cond: 100, a_rest: '2일', b_rest: '2일' }).state, { feed: 200 }), ff = turn(Z, d, { ff: true }), day = turn(Z, d, { dayPassed: true });
    return [ff.state.vars.vy_on === '' && ff.state.vars.location === '숙소' && look(Z, ff.state, 'weekday') === '일' && !prompt(ff).includes('[돌아온 아침]') && day.state.vars.vy_on === '' && day.state.vars.location === '숙소' && look(Z, day.state, 'elapsed') === look(Z, d, 'elapsed') + 1 && day.state.vars.a_did === '여행', J([look(Z, ff.state, 'weekday'), ff.state.vars.location, day.state.vars.location, day.state.vars.a_did])];
  });
  check('여행 지도 — 시장이 열리면 정제소 지도에 이정표가 생기고, 열린 지역만 이름이 보인다. 가 있으면 현재 위치가 뜬다', () => {
    const view = (st, sheet) => mapView(Z, st, engine.makeLookup, sheet ? { sheet } : {}), shut = view(MON({ pl_on: false })), open = view(MON()), st = view(MON(), 'planets'), here = view(go().state), door = (v) => v.exits.map((e) => e.label);
    const on = st.zones.filter((z) => z.open).map((z) => z.label), g = [door(shut), shut.strip.map((s) => s.label), door(open), on, st.bg, !!st.veiled, here.sheet, here.here?.name, here.strip.map((s) => s.label)];
    return [J(g) === J([[], ['정제소', '밀브룩'], ['다른 행성'], [VD.at, RG.at, TV.at], 'map_planets', false, 'planets', VD.at, ['정제소', '밀브룩', '행성']]) && S.map.sheets[1].zones.every((z) => z.x >= 0 && z.y >= 0 && z.x + z.w <= 100 && z.y + z.h <= 92), J(g)];
  });
  check('여행지의 그림 — 낮과 저녁은 낮 그림, 밤은 밤 그림. 밀브룩에 비가 와도 그대로고, 곡도 밀브룩의 날씨를 안 따른다(낮과 저녁은 그곳의 곡, 밤은 밤 곡)', () => {
    const cfg = vn.vnConfig(S), names = assetsMod.assetNameSet([...BG_NAMES, ...STAR_NAMES]), bg = (st) => vn.pickBg(vn.bgCandidates(cfg.bg.pattern, vn.stateScene(S, cfg, st, { makeLookup: engine.makeLookup, mapView }).words, cfg.bg.fallback), names), bad = [];
    for (const p of P) for (const weather of ['맑음', '비', '눈', '흐림']) for (const [h, w] of [[13, 'day'], [18, 'day'], [22, 'night']]) { const s = later(withVars(fresh(S), { ...OPEN, location: p.at, vy_on: p.name, vy_day: p.name, vy_with: A.name, weather }), (h - 7) * 60), got = bg(s), tune = cfg.bgm.filter((x) => !x.packs?.length).find((x) => !x.when || evaluate(x.when, engine.makeLookup(S, s.vars), null))?.name; if (got !== `bg.${p.w}.${w}.clear` || tune !== (h < 20 ? p.tune : 'bgm_night')) bad.push([p.at, weather, h, got, tune]); }
    return [!bad.length && STAR_NAMES.length === 15 && new Set(P.map((p) => p.tune)).size === P.length && P.every((p) => /^bgm_[a-z]+$/.test(p.tune) && ['bgm_fest', 'bgm_fest_calm'].includes(p.fest.tune)), J(bad.slice(0, 3)) + P.map((p) => `${p.tune}/${p.fest.tune}`).join(' ')];
  });

  console.log('━━ 🏮 행성 축제와 간판 ━━');
  const F = V.fest, DAY = (m, d, y = 2188, h = 8) => (Date.UTC(y, m - 1, d, h) - Date.UTC(2187, 3, 1, 8)) / 60000 + engine.initState(Z).vars[EPOCH_KEY], ALLOPEN = { ...Object.fromEntries(P.flatMap((p) => [[p.sh, 44], [p.br, 2]])), credits: 400000, wk_start: 400000, my_birth: '', a_birth: '2186-1-9', b_birth: '2186-1-9', day_seen: 'x', ye_seen: 2199 };
  const on = (m, d, v = {}, y = 2188, h = 8, bot = Z) => { const s = withVars(fresh(bot), { ...OPEN, ...ALLOPEN, ...v }); s.vars[EPOCH_KEY] = DAY(m, d, y, h); return s; };
  // 그 축제의 첫 월요일 아침 — back만큼 앞의 주
  const monday = (p, v = {}, back = 0, y = 2188) => { for (let i = 0; i < 7; i++) { const s = on(...p.fest.from, v, y); s.vars[EPOCH_KEY] += (i - back * 7) * 1440; if (look(Z, s, 'weekday') === '월') return s; } }, leave = (p, v = {}, y = 2188) => turn(Z, monday(p, { vy_who: A.name, vy_to: p.name, ...v }, 0, y), { arm: ['vy_go'] });
  const cfgV = vn.vnConfig(S), scene = (st) => ({ bg: vn.pickBg(vn.bgCandidates(cfgV.bg.pattern, vn.stateScene(S, cfgV, st, { makeLookup: engine.makeLookup, mapView }).words, cfgV.bg.fallback), assetsMod.assetNameSet([...BG_NAMES, ...STAR_NAMES])), tune: cfgV.bgm.filter((x) => !x.packs?.length).find((x) => !x.when || evaluate(x.when, engine.makeLookup(S, st.vars), null))?.name });

  check('행성 축제 — 다섯이 한 해에 열나흘씩, 서로 안 겹치고 밀브룩의 큰 날과는 이틀까지만 겹친다. 윤년에도 같고 달력의 그림과 하루도 안 어긋난다', () => {
    const C = SC.require('calendar'), TM = SC.require('time').timeConfig(S), minis = VY.MARKS.filter((m) => m.mini), days = {}, sale = {}, clash = {}, off = []; let two = 0;
    for (let i = 0; i < 365 + 366; i++) { const s = on(3, 1, {}, 2187 + 1); s.vars[EPOCH_KEY] += i * 1440; const now = look(Z, s, 'vf_now'), sl = look(Z, s, 'vf_sale'), y = look(Z, s, 'year') + (look(Z, s, 'month') < 3 ? -1 : 0), today = Math.floor(s.vars[EPOCH_KEY] / 1440), marks = C.daysIn(TM, minis, {}, today, today).length; if (now) days[y + now] = (days[y + now] || 0) + 1; if (sl) sale[y + sl] = (sale[y + sl] || 0) + 1; if (now && sl !== now) two++; if ((marks > 0) !== !!now || marks > 1) off.push([look(Z, s, 'month'), look(Z, s, 'dom'), now, marks]); if (now && ['festival', 'holiday'].includes(look(Z, s, 'day_kind'))) clash[now] = (clash[now] || 0) + 1; }
    return [Object.keys(days).length === 10 && Object.values(days).every((n) => n === F.days) && Object.values(sale).every((n) => n === F.days + F.soon) && !two && !off.length && Object.values(clash).every((n) => n <= 4) && VY.MARKS.every((m) => !m.id && !m.tell && m.when === 'pl_on'), J([days, clash, two, off.slice(0, 4)])];
  });
  check('행성 축제 — 이름 · 자리 · 있는 일이 안 겹치고 짧다. 두 주 내내 밀브룩의 하루를 안 막는다(day_id가 비어 있다)', () => {
    const f = P.map((p) => p.fest), u = (l) => new Set(l).size === l.length, tales = f.flatMap((x) => x.tales), bad = [...tales.filter((t) => t.length > 50 || /[{}\d]|둘이|아이/.test(t) || P.some((p) => p.tales.includes(t))), ...f.filter((x) => x.see.length > 150 || x.late.length > 90 || /[{}]/.test(x.see + x.late + x.board + x.spot) || !cfgV.bgm.some((b) => b.name === x.tune)).map((x) => x.name)];
    const s = on(8, 20), quietDay = [look(Z, s, 'day_id'), look(Z, s, 'vf_now'), look(TWO, s, 'day_kind')], shut = withVars(s, { pl_on: false });
    return [f.length === 5 && !bad.length && tales.length === 15 && [tales, f.map((x) => x.name), f.map((x) => x.icon), f.map((x) => x.spot), f.map((x) => x.board)].every(u) && J(quietDay) === J(['', LN.name, '']) && look(Z, shut, 'vf_now') === '' && look(Z, shut, 'vf_sale') === '', J([bad, quietDay])];
  });
  check('행성 축제 — 두 주 안에 가면 저절로 축제날이다: 닿는 시각 · 축제의 글과 있는 일 · 그림과 곡 · 축제 도장. 날이 아니면 보통 여행이다', () => {
    const bad = []; for (const p of P) {
      const t = leave(p), v = t.state.vars, q = prompt(t), tale = look(Z, t.state, 'vy_tale'), s = scene(t.state), n = scene(later(t.state, (22 - p.fest.hour) * 60)), late = prompt(turn(Z, later(t.state, (22 - p.fest.hour) * 60)));
      const g = [v.vy_fest === true, v.location === p.at, hour(t.state) === p.fest.hour, q.includes(p.fest.see), !q.includes(p.see), q.includes(p.fest.name), p.fest.tales.includes(tale) && q.includes(tale), q.includes(`${p.rival}의 것이다`), !q.includes(p.fest.late), late.includes(p.fest.late), s.bg === `bg.${p.w}_fest`, s.tune === p.fest.tune, n.bg === (p.fest.all ? `bg.${p.w}_fest` : `bg.${p.w}.night.clear`), v[p.vp].endsWith(A.name) && v[p.memo] === v[p.vp], v[p.vq] === look(Z, t.state, 'year'), look(Z, t.state, 'vf_stamps') === 1, !/undefined|NaN/.test(q)];
      if (g.includes(false)) bad.push([p.name, g.map((x, i) => (x ? '' : i)).filter((x) => x !== '').join(), s, n]);
    }
    const off = turn(Z, monday(LN, { vy_who: A.name, vy_to: VD.name }), { arm: ['vy_go'] }), before = turn(Z, monday(LN, { vy_who: A.name, vy_to: LN.name }, 2), { arm: ['vy_go'] });
    return [!bad.length && !off.state.vars.vy_fest && !before.state.vars.vy_fest && prompt(before).includes(LN.see) && before.state.vars.vp_linea === '' && scene(before.state).bg === 'bg.linea.day.clear', J([bad, off.state.vars.vy_fest, before.state.vars.vy_fest])];
  });
  check('행성 축제 — 그날 밤 기분이 더 오르고, 사진과 지난 하루에 축제가 남고, 이튿날이면 끝난다. 먼저 돌아와도 축제에 간 날이다', () => {
    const end = (st) => { let t = turn(Z, st, { arm: ['sleep'] }); if (hour(t.state) !== 7) t = turn(Z, t.state, { arm: ['sleep'] }); return t; }, been = { vs_linea: 1, vd_linea: '먼젓번' }, z = end(leave(LN, been).state), plain = end(turn(Z, monday(LN, { ...been, vy_who: A.name, vy_to: LN.name }, 2), { arm: ['vy_go'] }).state), v = z.state.vars, photo = z.send.state.papers.now.find((x) => x.id === 'voyage_photo'), home = end(turn(Z, leave(LN, been).state, { arm: ['vy_home'] }).state);
    return [v.a_mood - plain.state.vars.a_mood === F.mood && photo.photo.bg === 'bg.linea_fest' && photo.title === LN.fest.name && look(Z, z.state, 'a_say') === `여행 · ${LN.name} · ${LN.fest.name}` && prompt(z).includes(`축제가 열렸다 — 「${LN.fest.name}」`) && !v.vy_fest && end(z.state).state.vars.vf_saw === '' && home.send.state.papers.now.find((x) => x.id === 'voyage_photo').photo.bg === 'bg.linea_fest' && !!look(Z, later(z.state, 7 * 1440), 'vf_seen'), J([v.a_mood, plain.state.vars.a_mood, photo?.title, photo?.photo.bg, look(Z, z.state, 'a_say')])];
  });
  check('축제 간판 — 한 주 앞부터 산다. 값이 나가고, 일요일 밤에 점유율이 오르고, 축제에 가면 우리 간판이 걸려 있다. 한 해에 한 번', () => {
    const buy = (st) => engine.runInstant(Z, st, 'vf_buy'), pre = monday(LN, {}, 1), b = buy(pre), v = b.state.vars, again = buy(b.state), said = prompt(turn(Z, b.state)), early = buy(monday(LN, {}, 2)), go2 = turn(Z, withVars(later(b.state, 7 * 1440), { vy_who: A.name, vy_to: LN.name }), { arm: ['vy_go'] });
    const sat = later(b.state, 6 * 1440), sunday2 = withVars(sat, { sw_milk: 0 }), night = turn(Z, sunday2, { arm: ['sleep'] }).state.vars, cap = turn(Z, withVars(sunday2, { br_linea: 1, sh_linea: 38 }), { arm: ['sleep'] }).state.vars, full = withVars(pre, { br_linea: 2, sh_linea: 80 });
    return [look(Z, pre, 'vf_sale') === LN.name && b.done && 400000 - v.credits === F.sign.linea && v.wk_etc === -F.sign.linea && v.vf_sign === LN.name && v.vb_linea === F.share * 2 && v.vg_linea === 1 && !again.done && !early.done && said.includes('[축제 간판]') && said.includes(LN.fest.board) && said.includes('그곳에 간 것은 아니다') && prompt(go2).includes('정제소의 것이다') && !prompt(go2).includes(`${LN.rival}의 것이다`) && look(Z, sunday2, 'weekday') === '일' && night.sh_linea === 44 + F.share * 2 && night.gn_linea === F.share * 2 && night.vb_linea === 0 && cap.sh_linea === 40 && cap.pl_hit.includes(LN.name) && look(Z, full, 'vf_room') === 0 && buy(full).done, J([400000 - v.credits, night.sh_linea, night.gn_linea, cap.sh_linea, cap.pl_hit])];
  });
  check('축제 간판 — 명성의 뒤 등급이면 이름값만큼 싸다(rev 61). 50cr 단위이고, 산 값과 단추의 값이 같다', () => {
    const F = T.fame, cost = (fame, more = {}) => look(Z, monday(LN, { fame, ...more }, 1), 'vf_cost'), base = cost(F.at[F.far.from] - 1), far = [0, 1, 2].map((k) => cost(F.at[F.far.from + k])), pre = monday(LN, { fame: F.at[F.far.from + 1] }, 1), b = engine.runInstant(Z, pre, 'vf_buy');
    return [base === LN.fest.sign && J(far) === J(F.far.off.map((o) => Math.round(LN.fest.sign * (100 - o) / 5000) * 50)) && far.every((x) => x % 50 === 0 && x < base) && b.done && pre.vars.credits - b.state.vars.credits === far[1] && cost(F.at[F.far.from + 1], { vg_linea: 1 }) < Math.round(LN.fest.sign * T.voyage.fest.up / 50) * 50, J([base, far])];
  });
  check('축제 간판 — 축제가 끝나면 내려가고, 다음 해 그곳의 값만 4분의 1 오른다. 외상이 있거나 돈이 모자라거나 20%를 못 채웠으면 못 산다', () => {
    let s = engine.runInstant(Z, on(8, 31), 'vf_buy').state; const last = s.vars.vf_sign; s = turn(Z, s, { arm: ['sleep'] }).state; const kept = s.vars.vf_sign; s = turn(Z, s, { arm: ['sleep'] }).state;
    const cost = (p, n) => look(Z, monday(p, { [p.vg]: n }), 'vf_cost'), why = (v) => look(Z, monday(LN, v), 'vf_why');
    return [last === LN.name && s.vars.vf_sign === '' && P.every((p) => cost(p, 0) === F.sign[p.id] && cost(p, 1) === F.sign[p.id] * F.up) && cost(LN, 30) === cost(LN, 12) && look(Z, monday(CR, { vg_linea: 3 }), 'vf_cost') === F.sign.core && why({ relief_owed: 30 }).includes('외상') && why({ credits: 24999 }).includes('모자란다') && why({ sh_linea: 39 }).includes('나온 자리가 없다') && why({}) === '', J([last, kept, s.vars.vf_sign, cost(LN, 1), cost(CR, 12)])];
  });
  check('축제 소식 — 톡은 한 해에 한 통, 할 일은 월요일에만. 간판을 걸면 다음 월요일 신문이 안다. 20%를 못 채운 곳은 말하지 않는다', () => {
    const M = SC.require('messenger'), count = (st) => (st.msgr?.rooms.find((r) => r.key === 'coop')?.msgs || []).filter((m) => m.title === '축제 배편 안내' || m.title === '지금 축제가 열리고 있습니다').length; let s = turn(TWO, withVars(on(8, 9, {}, 2188, 8, TWO), {})).state; const c0 = count(s); for (let i = 0; i < 24; i++) s = turn(TWO, withVars(s, { visit_kind: 0, feed: 90 }), { arm: ['sleep'] }).state; const c1 = count(s), last = s.msgr.rooms.find((r) => r.key === 'coop').msgs.find((m) => m.title === '축제 배편 안내');
    const home = (st) => screen(Z, st), todo = '등불 밀물 — 8월 31일까지', mon = monday(LN), sign = '큰 간판 자리가 나왔다', facts = (st) => TWO.gazette.facts.map((f) => engine.renderTemplate(f, engine.makeLookup(TWO, st.vars))).join('|');
    let b = engine.runInstant(Z, monday(LN), 'vf_buy').state; const seen = []; for (let i = 0; i < 9; i++) { seen.push(look(Z, b, 'weekday') + (b.vars.vf_news ? 1 : 0)); b = turn(Z, withVars(b, { visit_kind: 0, visit_who: '' }), { arm: ['sleep'] }).state; }
    const g = [c0, c1, home(mon).includes(todo), home(later(mon, 1440)).includes(todo), home(withVars(mon, { sh_linea: 30 })).includes(todo), home(withVars(mon, { vq_linea: 2188 })).includes(todo), home(monday(LN, {}, 1)).includes(sign), home(mon).includes(sign), facts(withVars(mon, { vf_news: '휴양 행성 리네아의 등불 밀물' })).includes('1면감'), facts(mon).includes('먼 곳의 소식: 휴양 행성 리네아'), facts(withVars(mon, { sh_linea: 0 })).includes('먼 곳의 소식')];
    return [J(g) === J([0, 1, true, false, false, false, true, false, true, true, false]) && seen.join(' ') === '월1 화1 수1 목1 금1 토1 일1 월1 화0' && !/[{}]|undefined/.test(last.body), J([g, seen, last?.body])];
  });
  check('일주 — 다섯 번째 축제에서 돌아온 자리에 증서가 한 번 나온다. 도장은 해가 바뀌어도 그대로고, 여럿이 가도 된다', () => {
    const four = Object.fromEntries(P.slice(0, 4).map((p) => [p.vp, '2187년 · 아즈키'])), t = leave(CR, { ...four, vy_who: VY.ALL }, 2189), a = turn(Z, t.state, { arm: ['sleep'] }), z = hour(a.state) === 7 ? a : turn(Z, a.state, { arm: ['sleep'] }), papers = (x) => x.send.state.papers.now.map((p) => p.id), cert = z.send.state.papers.now.find((p) => p.id === 'voyage_tour'), n = turn(Z, z.state, { arm: ['sleep'] }), more = turn(Z, withVars(z.state, { vy_week: false, vy_who: VY.ALL, vy_to: VD.name, date_day: '', pair_day: '' }), { arm: ['vy_go'] }), back = turn(Z, more.state, { arm: ['vy_home'] }), early = turn(Z, t.state, { arm: ['vy_home'] });   // 그 뒤의 여행에서 돌아와도 또 나오지 않는다
    return [more.state.vars.vy_on === VD.name && back.state.vars.vy_on === '' && !papers(back).includes('voyage_tour') && papers(early).includes('voyage_tour') && look(Z, t.state, 'vf_stamps') === 5 && !papers(t).includes('voyage_tour') && !!cert && cert.title === '일주 증서' && papers(z).includes('voyage_photo') && !papers(n).includes('voyage_tour') && z.state.vars.vp_veldra === '2187년 · 아즈키' && !Object.values(cert).some((x) => typeof x === 'string' && /[{}]|undefined/.test(x)), J([papers(t), papers(z), papers(n), cert?.sub])];
  });
  check('축제 화면 — 수첩에 축제 줄이 있고, 열려 있으면 언제까지인지, 다녀왔으면 언제 누구와인지, 간판을 걸었으면 몇 번인지 말한다. 이상한 글자가 없다', () => {
    const st = monday(LN, { vy_who: A.name, vy_to: LN.name, vp_torva: '2188년 2월 15일 · 아즈키', vg_torva: 2, vs_torva: 1, vd_torva: '2188년 2월 15일 · 아즈키' }), app = screen(Z, st, 'voyage', 'vy_to'), done = screen(Z, engine.runInstant(Z, st, 'vf_buy').state, 'voyage'), cap = screen(Z, withVars(st, { sh_linea: 80 }), 'voyage'), none = screen(Z, monday(LN, {}, 3), 'voyage'), cal = SC.require('calendar').calView(Z, st, {}), off = SC.require('calendar').calView(Z, withVars(st, { pl_on: false }), {});
    const marks = (c) => c.month.cells.filter((x) => x.marks.some((m) => m.label.includes('등불 밀물'))).length + '/' + c.month.cells.filter((x) => x.marks.some((m) => m.label === '행성 축제 기간')).length;
    return [app.includes('여행 수첩 — 2 / 10') && app.includes('지금 열려 있다 — 8월 31일까지') && app.includes('6월 1일부터 두 주') && app.includes('· 🪧 2번') && app.includes('축제날이라 기분 +4 더') && app.includes('지금 등불 밀물 — 8월 31일까지') && app.includes('등불 밀물의 큰 간판') && app.includes('25,000cr에 걸기') && app.includes('점유율 +3%p') && app.includes('두면 리네아 식품의 것이 걸린다') && done.includes('올해는 선착장에 띄우는 가장 큰 등불에 정제소의 이름이') && cap.includes('점유율은 안 오른다') && !none.includes('큰 간판') && marks(cal) === '1/14' && marks(off) === '0/0' && ![app, done, cap, none].some((x) => /undefined|NaN|[{}]/.test(x)), J([marks(cal), marks(off)]) + app.slice(330, 1500)];
  });
  check('축제와 서약 — 축제날 그 자리에서 서약하면 증서의 그림도 축제다', () => {
    const st = leave(LN).state, at = (v) => look(Z, withVars(st, { vow_at: LN.at, ...v }), 'vow_bg');
    return [at({}) === 'bg.linea_fest' && at({ vy_fest: false }) === 'bg.linea.day.clear', J([at({}), at({ vy_fest: false })])];
  });
  turnNo = keep;
}

console.log('━━ 📜 물려받은 정제소 · 🤝 같이 일하기 · 한 해 기록 ━━');
{
  const keep = turnNo, { evaluate } = SC.require('expr'), { EPOCH_KEY } = SC.require('time'), W = require('./work'), Y = require('./yearbook'), ST = require('./story'), [A, B2] = DUO, prompt = (t) => String(t.send.promptBlock);   // 끝에서 turnNo를 되돌린다 — 뒤 시험의 굴림을 안 민다
  const bot = (schema, re) => { const q = JSON.parse(J(schema)); delete q.rules.randomEvents; q.rules.events = q.rules.events.filter((e) => re.test(e.id)); return q; };
  const TALE = bot(TWO, /^story_/), RICH = { interest_paid: true, owed: 0, credits: 5000, feed: 90, order_good: '우유', order_left: 0, market_next: '—', visit_kind: 0, visit_who: '' }, act = (st) => look(TALE, st, 'scn_act');
  const later = (s, min) => { const x = JSON.parse(J(s)); x.vars[EPOCH_KEY] += min; return x; };
  /** 하루씩 살며 막이 열린 날과 그다음 답에 실린 글을 적는다 */
  const live = (st, days, vars = () => ({})) => {
    let s = st, was = act(st), told = null; const got = [];
    for (let i = 0; i < days; i++) {
      const t = turn(TALE, withVars(s, { ...RICH, ...vars(s) }), { arm: ['sleep'] }); if (told) { told.p = prompt(t); told = null; }
      s = t.state; if (act(s) !== was) { was = act(s); told = { act: was, day: look(TALE, s, 'elapsed'), wd: look(TALE, s, 'weekday'), id: look(TALE, s, 'day_id') }; got.push(told); }
    }
    return { s, got };
  };
  const known = (from) => (s) => ({ fame: look(TALE, s, 'elapsed') >= from ? 40 : 0 }), opening = (id) => ST.ACTS.find((a) => a.id === id).notify, CO = ST.COMPANY;

  check('이야기 — 1부 다섯 막과 2부 세 막. 처음엔 친척의 사정을 아무도 말하지 않고, 앞질러 지어내지 말라고 이른다. 안 열린 내막은 어디에도 없다', () => {
    const p = prompt(turn(TALE, fresh(TALE))), aux = J(engine.buildAuxPrompt(TALE, fresh(TALE), '글', '말', ''));
    return [J(S.scenario.acts.map((a) => a.id)) === J(['heir', 'key', 'tab', 'bram', 'unsold', 'beyond', 'across', 'noauction']) && p.includes('[이야기 지침]') && p.includes('먼 친척의 유산') && p.includes('지어내지') && ![CO, '외상', '열쇠', '흉년'].some((w) => p.includes(w) || aux.includes(w)), p.slice(p.indexOf('[이야기 지침]'), p.indexOf('[이야기 지침]') + 300)];
  });
  let long = null; const five = () => (long = long || live(fresh(TALE), 150, known(70)));   // 다섯 달 — 한 번만 산다
  check('이야기 — 다섯 달을 살면 차례로 열린다: 4월 중순 · 첫 이자 뒤 · 이름이 알려진 뒤 · 8월. 평일의 보통 날에만, 두 주는 띄운다', () => {
    const g = five().got, d = g.map((x) => x.day), N = T.story;
    return [J(g.map((x) => x.act)) === J(['key', 'tab', 'bram', 'unsold']) && d[0] >= N.key && d[0] <= N.key + 4 && d[1] >= N.tab && d[1] <= N.tab + 5 && d[2] >= 70 && d[2] <= 76 && d[3] >= N.unsold && d[3] <= N.unsold + 5 && g.every((x) => x.wd !== '일' && x.id === '') && d.slice(1).every((x, i) => x - d[i] >= N.gap), J(g.map((x) => [x.act, x.day, x.wd, x.id]))];
  });
  check('이야기 — 막이 열린 다음 답에 그 장면이 한 번만 실리고, 그 뒤에는 밝혀진 내막만 조용히 남는다', () => {
    const { s, got } = five(), p = prompt(turn(TALE, s)), bad = got.filter((x) => !x.p?.includes(opening(x.act)) || !x.p.includes('이번 글의 장면')).map((x) => x.act), again = ST.ACTS.filter((a) => a.notify && p.includes(a.notify)).map((a) => a.id), lost = ST.ACTS.filter((a) => a.secret && !p.includes(a.secret)).map((a) => a.id);
    return [got.length === 4 && !bad.length && !again.length && !lost.length && p.includes('평소의 하루가 먼저') && !p.includes('이번 글의 장면') && !/undefined|NaN/.test(p.slice(p.indexOf('[이야기 지침]'))), J([bad, again, lost])];
  });
  check('이야기 — 방송 · 데이트 · 같이 일하는 중 · 일요일 · 폭설 · 저녁 · 외출에는 안 열린다', () => {
    const key = S.scenario.acts[1].unlock, base = withVars(fresh(S), { day_seen: '' }), at = (d, h, v = {}) => !!evaluate(key, engine.makeLookup(S, later(withVars(base, v), d * 1440 + (h - 7) * 60).vars), null);   // d = 4월 2일 월요일부터
    const g = [at(14, 9), at(4, 9), at(14, 19), at(13, 9), at(14, 9, { cast_on: true }), at(14, 9, { date_day: A.name }), at(14, 9, { pair_on: A.name }), at(14, 9, { bond_ask: A.name }), at(14, 9, { location: '호수 공원' }), at(14, 9, { snow_mon: 15, snow_kind: 1 })];
    return [J(g) === J([true, ...Array(9).fill(false)]), J(g)];
  });
  check('이야기 — 이자가 없는 평화에서도, 이자를 못 내는 판에서도 외상 장부가 열린다. 이름이 안 알려져도 브램은 온다', () => {
    const open = (id, vars, d) => !!evaluate(S.scenario.acts.find((a) => a.id === id).unlock, engine.makeLookup(S, later(withVars(fresh(S), { story_day: 14, ...vars }), d * 1440 + 120).vars), null);
    const g = [open('tab', { difficulty: '평화' }, 36), open('tab', { rent_run: 0 }, 36), open('tab', { rent_run: 1 }, 36), open('tab', { rent_run: 0 }, 59), open('bram', { story_day: 40 }, 65), open('bram', { story_day: 40, fame: 40 }, 65), open('bram', { story_day: 40 }, 106), open('bram', { story_day: 100, fame: 40 }, 106)];
    return [J(g) === J([true, false, true, true, false, true, true, false]), J(g)];
  });
  check('이야기 — 하던 판에 덮어도 첫 막부터, 두 주 넘게 띄워 하나씩 열린다', () => {
    const old = later(fresh(TALE), 160 * 1440); for (const k of ['scn_idx', 'scn_turns', 'story_day', 'story_reply', 'story_sent']) delete old.vars[k]; old.vars.origin = '대출로 낙찰';
    const r = live(old, 75, () => ({ fame: 300, rent_run: 9 })), d = r.got.map((x) => x.day);
    return [J(r.got.map((x) => x.act)) === J(['key', 'tab', 'bram', 'unsold']) && d.slice(1).every((x, i) => x - d[i] >= T.story.gap), J(r.got.map((x) => [x.act, x.day]))];
  });
  check('이야기 — 마지막 막 뒤에 매니저 앞으로 편지가 한 번 온다. 고른 답이 남고, 안 고르면 서랍에 넣어 둔 것이 된다', () => {
    const ev = TALE.rules.events.find((e) => e.id === 'story_letter'), s0 = withVars(later(fresh(TALE), 127 * 1440), { scn_idx: 4, scn_turns: 9, story_day: 123, ...RICH });
    const early = turn(TALE, withVars(s0, { story_day: 126 })).state, s1 = turn(TALE, s0).state, two = turn(TALE, s1), on = prompt(two);
    const picks = ev.choices.map((c) => { const v = JSON.parse(J(s1.vars)); for (const e of c.effects) v[e.set] = evaluate(e.expr, engine.makeLookup(TALE, v), null); return v.story_reply; });
    let idle = two.state; for (let i = 0; i < 4 && idle.meta.pendingChoice; i++) idle = turn(TALE, idle).state; const p = prompt(turn(TALE, idle)), rest = live(idle, 12).s;
    return [!early.meta.pendingChoice && !!s1.meta.pendingChoice && on.includes(CO) && on.includes(ev.notify) && new Set(picks).size === 3 && !picks.includes('—') && idle.vars.story_reply === picks[2] && /서랍에 넣어/.test(p) && !rest.meta.pendingChoice, J([!!early.meta.pendingChoice, !!s1.meta.pendingChoice, picks, idle.vars.story_reply])];
  });
  check('이야기 — 브램의 메신저는 술 한 병 전에는 얼버무리고, 뒤에는 이야기해 준다. 첫 톡에 놀란 기색이 있다', () => {
    const a = engine.renderTemplate(TWO.messenger.people['브램 머서'].now, engine.makeLookup(TWO, fresh(TWO).vars)), b = engine.renderTemplate(TWO.messenger.people['브램 머서'].now, engine.makeLookup(TWO, fresh(TWO, { scn_idx: 3 }).vars));
    return [a.includes('얼버무') && !b.includes('얼버무') && b.includes('다 털어놓') && !a.includes('외상') && /안 올 줄/.test(TWO.messenger.notices.find((n) => n.id === 'bram_hello').text), J([a, b])];
  });
  check('이야기 — 글마다 길이가 알맞고, 회사 이름은 한 곳에서 온다. 식구의 이름은 없다', () => {
    const all = ST.ACTS.flatMap((a) => [a.notify, a.secret].filter(Boolean)), text = fs.readFileSync(__P('story.js'), 'utf8');
    return [all.every((t) => t.length <= 330 && !/undefined/.test(t)) && ST.ACTS.filter((a) => a.secret).every((a) => a.secret.length <= 230) && text.split(CO).length === 2 && !READY.some((p) => all.join().includes(p.name)), J(all.map((t) => t.length))];
  });

  // ── 같이 일하기 ──
  const WORK = bot(TWO, /^pair_|_visit\d$|^tie_seen$/), mon = (v = {}) => withVars(fresh(WORK), { ...RICH, day_seen: '', weather: '맑음', temp: 20, a_cond: 100, b_cond: 100, ...v }), why = (s) => look(WORK, s, 'pair_why'), pair = (s, more = {}) => turn(WORK, s, { arm: ['pair_go'], ...more });
  check('같이 일하기 — 누르면 아홉 시 생산실로 가서 그날 담당의 일을 한다. 작은 일은 첫 장면에만, 다른 식구는 없다고 알린다', () => {
    const t = pair(mon({ b_in: true, pair_who: A.name })), p = prompt(t), q = prompt(turn(WORK, t.state)), tale = look(WORK, t.send.state, 'pair_tale');
    return [t.send.state.vars.location === '생산실' && look(WORK, t.send.state, 'hour') === 9 && p.includes('[같이 일하는 중] 아즈키와') && tale.length > 8 && p.includes(tale) && p.includes('거들 만한 일') && q.includes('[같이 일하는 중]') && !q.includes(tale) && p.includes('우유 · 매니저와 같이') && t.state.vars.pairs === 1, J([t.send.state.vars.location, look(WORK, t.send.state, 'clock'), tale]) + p.slice(p.indexOf('[같이 일하는 중]'), p.indexOf('[같이 일하는 중]') + 260)];
  });
  check('같이 일하기 — 그날 밤 그 사람의 상급 확률만 5%p 오르고, 이튿날이면 다시 고를 수 있다. 농장이면 밭으로 가고 사료가 하나 더', () => {
    const plain = mon({ b_in: true }), s = pair(mon({ b_in: true, pair_who: A.name })).state, up = look(WORK, s, 'a_hi') - look(WORK, plain, 'a_hi'), other = look(WORK, s, 'b_hi') - look(WORK, plain, 'b_hi'), n = turn(WORK, s, { arm: ['sleep'] }).state;
    const f0 = mon({ a_job: '농장', feed: 40 }), f = pair(f0), a = turn(WORK, f.state, { arm: ['sleep'] }).state, b = turn(WORK, f0, { arm: ['sleep'] }).state;
    return [up === T.together.hi && other === 0 && n.vars.pair_day === '' && n.vars.pair_on === '' && why(n) === '' && f.send.state.vars.location === '밭' && prompt(f).includes('밭과 우리') && a.vars.feed - b.vars.feed === T.together.feed, J([up, other, why(n), a.vars.feed, b.vars.feed])];
  });
  check('같이 일하기 — 못 하는 까닭을 말한다: 일요일 · 저녁 · 오늘 이미 · 방송 · 데이트 · 외출 · 쓰러짐 · 축제 · 둘만의 장면', () => {
    const sun = withVars(nights(quiet(TWO), fresh(quiet(TWO)), 6), RICH), g = [why(mon()), look(WORK, sun, 'pair_why'), why(later(mon(), 11 * 60)), why(mon({ pair_day: A.name })), why(mon({ cast_on: true })), why(mon({ date_on: A.name, date_day: A.name })), why(mon({ location: '호수 공원' })), why(mon({ a_down: 2 })), why(mon({ fest: true })), why(mon({ bond_ask: A.name }))];
    return [g[0] === '' && g.slice(1).every((x) => typeof x === 'string' && x.length > 5) && new Set(g.slice(1)).size >= 7 && !canDo(WORK, mon({ cast_on: true }), 'pair_go'), J(g)];
  });
  check('같이 일하기 — 아무나면 이야기한 지 가장 오래된 사람. 고른 사람이 못 하는 날이면 일하는 사람에게 간다', () => {
    const to = (v) => look(WORK, mon({ b_in: true, ...v }), 'pair_to'), g = [to({}), to({ b_lone: 4, a_lone: 1 }), to({ b_lone: 4, pair_who: A.name }), to({ pair_who: B2.name, b_down: 2 }), look(WORK, mon({ b_lone: 9 }), 'pair_to')];
    return [J(g) === J([A.name, B2.name, A.name, A.name, A.name]), J(g)];
  });
  check('같이 일하기 — 다른 데로 옮기면 끝난다. 일하는 동안에는 아무도 안 찾아온다', () => {
    const s = pair(mon({ b_in: true, pair_who: A.name, b_bond: 2, visit_kind: 1, visit_who: B2.name, visit_no: 1 })), out = turn(WORK, withVars(s.state, { visit_kind: 0 }), { changes: { location: '부엌' } }).state, q = prompt(turn(WORK, out));
    return [s.state.vars.visit_kind === 1 && !J(s.state.meta.pendingNotifies).includes('찾아온') && s.state.vars.pair_on === A.name && out.vars.pair_on === '' && out.vars.pair_day === A.name && !q.includes('[같이 일하는 중]'), J([s.state.vars.visit_kind, out.vars.pair_on])];
  });
  check('같이 일하기 — 일마다 작은 일 셋. 안 겹치고, 계절과 날씨와 숫자를 말하지 않는다', () => {
    const all = Object.values(W.TALES).flat(), odd = all.filter((t) => t.length > 60 || /[{}]|비가|눈이 (?:와|내)|봄|여름|가을|겨울|\d|등급|상급/.test(t));
    return [J(Object.keys(W.TALES).sort()) === J([...JOBS].sort()) && Object.values(W.TALES).every((l) => l.length === 3) && new Set(all).size === all.length && !odd.length, J(odd)];
  });
  check('같이 일하기 — 홈의 할 일 · 앱 · 전체화면 단추에 있다. 아직 없는 사람은 잠겨 있다', () => {
    const s = mon({ b_in: true }), home = screen(WORK, s), app = screen(WORK, s, 'pair'), none = screen(WORK, mon(), 'pair'), done = screen(WORK, pair(s).state);
    return [home.includes('🤝 오늘 같이 일할 수 있다') && app.includes('같이 일하러 가기') && app.includes('아무나') && none.includes('🔒 카나타') && !done.includes('🤝 오늘 같이') && J(S.vn.actions) === J(['pair_go', 'sleep']) && !/undefined|NaN|[{}]/.test(app + none), app.slice(0, 400)];
  });

  // ── 한 해 기록 ──
  const rec = (s, id = 'a') => Object.fromEntries(Y.KEYS.map(([k]) => [k, s.vars[`${id}_y_${k}`]])), Q2 = quiet(TWO), sleep = (s) => turn(Q2, s, { arm: ['sleep'] }).state;
  check('한 해 기록 — 일한 날 · 상급 · 이야기 · 같이 일한 날 · 데이트 · 쓰러짐을 밤마다 센다. 쉰 날과 없는 사람은 안 센다', () => {
    const base = withVars(fresh(Q2), { ...RICH, a_cond: 100, a_mood: 100, upg_made: 3 }), a = sleep(withVars(base, { a_care: 2, pair_day: A.name })), fine = ['상급', '특급'].includes(a.vars.a_res) ? 1 : 0, b = sleep(withVars(a, { a_care: 0, a_down: 1 })), c = sleep(withVars(base, { date_day: A.name, a_care: -2 })), d = sleep(withVars(base, { a_cond: 1 })), d2 = sleep(d);
    return [J(rec(a)) === J({ work: 1, fine, talk: 1, pair: 1, cast: 0, date: 0, down: 0 }) && J(rec(b)) === J(rec(a)) && rec(c).date === 1 && rec(c).talk === 0 && rec(d).down === 1 && rec(d2).down === 1 && Object.values(rec(a, 'b')).every((x) => x === 0), J([rec(a), rec(b), rec(c), rec(d), rec(d2)])];
  });
  check('한 해 기록 — 품목마다 만든 양도 센다(송년회의 품목 상). 그날 만든 만큼만 쌓이고, 쓰러진 날과 다른 품목 · 없는 사람은 그대로다', () => {
    const made = (s, id = 'a') => Object.fromEntries(Object.values(GOODS).map((g) => [g.v, s.vars[id + '_y_' + g.v]])), base = withVars(fresh(Q2), { ...RICH, a_cond: 100, a_mood: 100 }), a = sleep(base), k = GOODS[a.vars.a_did]?.v, b = sleep(withVars(a, { a_cond: 100, feed: 90 })), c = sleep(withVars(a, { a_down: 2 }));
    const others = (s) => Object.entries(made(s)).filter(([v]) => v !== k).every(([, n]) => n === 0);
    return [!!k && a.vars.a_got > 0 && made(a)[k] === a.vars.a_got && made(b)[k] === a.vars.a_got + b.vars.a_got && made(c)[k] === a.vars.a_got && others(a) && others(b) && Object.values(made(b, 'b')).every((n) => n === 0), J([a.vars.a_did, a.vars.a_got, b.vars.a_got, made(a), made(b), made(c)])];
  });
  check('한 해 기록 — 방송은 나온 날로 센다: 켜서 본 방송의 진행자와 같이 나온 사람 · 홍보 담당 · 스스로 켠 사람. 하루에 몇 번을 켜도 하루', () => {
    const go = (st) => { const r = engine.runInstant(TWO, st, 'cast_go'); if (!r.done) throw new Error(r.blocked); return r.state; }, day = (v, on = 1) => { let s = withVars(fresh(Q2), { ...RICH, b_in: true, ...v }); for (let i = 0; i < on; i++) s = withVars(go(s), { cast_on: false }); const z = sleep(withVars(s, { cast_who: A.name, cast_with: '혼자' })); return [rec(z).cast, rec(z, 'b').cast]; };
    const g = [day({ cast_who: A.name, cast_with: B2.name }), day({ cast_who: B2.name }), day({ cast_who: A.name }, 3), day({ b_job: '홍보' }, 0), day({ free_who: B2.name }, 0), day({}, 0)];
    return [J(g) === '[[1,1],[0,1],[1,0],[0,1],[0,1],[0,0]]', J(g)];
  });
  check('한 해 기록 — 12월 31일까지 쌓이고 새해 첫날 밤에 0부터. 그날이 누구의 생일이어도 그렇다', () => {
    const s0 = later(withVars(fresh(Q2), { ...RICH, a_y_work: 200, a_y_talk: 90, a_y_down: 2, my_birth: '1-1' }), 273 * 1440), eve = [look(Q2, s0, 'month'), look(Q2, s0, 'dom')], a = sleep(s0), b = sleep(sleep(withVars(a, RICH)));   // 생일 파티가 하루 마감에 한 번 끼어든다
    return [J(eve) === '[12,31]' && a.vars.a_y_work >= 200 && a.vars.a_y_talk === 90 && a.vars.a_y_down === 2 && Object.values(rec(b)).every((x) => x === 0), J([eve, rec(a), rec(b)])];
  });
  check('한 해 기록 — 화면과 AI에게 안 보인다', () => { const s = fresh(S, { a_y_work: 77, a_y_fine: 66 }), p = String(engine.sendPhase(S, s, { rng: seededRng('t', 1, 's') }).promptBlock), aux = J(engine.buildAuxPrompt(S, s, '글', '말', '')), ys = S.vars.filter((v) => /_y_/.test(v.id)); return [!/일한 날|a_y_/.test(p + aux) && ys.length === READY.length * (Y.KEYS.length + Object.keys(GOODS).length) && ys.every((v) => v.quiet), J([ys.length, p.match(/.{10}일한 날.{10}/)?.[0]])]; });
  turnNo = keep;
}

console.log('━━ 💐 데이트와 찾아오기 ━━');
{
  const DT = require('./date'), TOWN = require('./village'), { evaluate } = SC.require('expr'), Q0 = quiet(), P = PEOPLE[0], nameOf = (s) => s.vars.location;
  const LIVE = (() => { const q = JSON.parse(J(S)); delete q.rules.randomEvents; q.rules.events = q.rules.events.filter((e) => /_visit\d$|^tie_seen$|^date_end$/.test(e.id)); return q; })();   // 데이트와 방문의 사건만 켠 봇
  const MON = (v = {}) => withVars(fresh(LIVE), { interest_paid: true, order_good: '우유', order_left: 0, day_seen: '', weather: '맑음', temp: 20, ...v }), go = (v, more = {}) => turn(LIVE, MON({ a_bond: 2, a_int: 20, credits: 500, date_who: P.name, date_at: '언덕 전망대', ...v }), { arm: ['date_go'], ...more }), say = (t) => String(t.send.promptBlock);
  const restDay = (st) => { let s = st; for (let i = 0; i < 7 && look(LIVE, s, 'today_a') !== '휴식'; i++) s = turn(LIVE, withVars(s, { visit_kind: 0, visit_who: '' }), { arm: ['sleep'] }).state; return withVars(s, { visit_kind: 0, visit_who: '' }); };
  check('데이트 — 곳마다 값과 작은 일 셋. 이름이 마을 표와 맞고, 사진 밑에 다 들어가고, 안 겹친다', () => {
    const names = Object.keys(T.date.cost), tales = Object.values(DT.TALES).flat(), bad = [...names.filter((n) => !TOWN.PLACES[n] || !DT.TALES[n]), ...Object.keys(DT.TALES).filter((n) => !(n in T.date.cost)), ...tales.filter((t) => t.length > 58 || /[{}]|비가|눈이 (?:와|내)|밤하늘|봄|여름|가을|겨울|\d살|아이/.test(t))];
    return [!bad.length && new Set(tales).size === names.length * 3 && DT.PLACES.length === names.length, J(bad)];
  });
  check('사람마다 — 가 보고 싶어 하는 곳 · 데이트 · 낮 둘 · 밤 둘 · 아침. 길이와 이름, 안 쓰는 말', () => {
    const bad = PEOPLE.flatMap((p) => { const o = p.out; if (!o) return [`${p.name}: 없음`]; const all = [o.date, ...o.day, ...o.night, o.morn]; return [!(o.love in T.date.cost) && '없는 곳', (o.day.length !== 2 || o.night.length !== 2) && '수', all.some((x) => x.length > 84 || x.length < 24) && '길이 ' + all.map((x) => x.length), all.some((x) => !x.includes(p.name)) && '이름', new Set(all).size !== 6 && '겹침', all.some((x) => /[{}]|\d살|아이처럼|어린|소녀|소년|낯섦|친숙|친애|연모|상애/.test(x)) && '안 쓰는 말'].filter(Boolean).map((x) => `${p.name}: ${x}`); });
    return [!bad.length && new Set(PEOPLE.map((p) => p.out.love)).size >= Math.min(6, PEOPLE.length), J(bad)];
  });
  const REST = restDay(MON({ a_bond: 2, a_int: 20, credits: 500 }));
  check('데이트 — 쉬는 날에 떠난다: 그곳으로 · 돈 · 친밀도, 그날의 일은 첫 장면에서만, 다른 식구는 없다고 알린다', () => {
    const s0 = withVars(REST, { date_who: P.name, date_at: '마을 중심가' }), t = turn(LIVE, s0, { arm: ['date_go'] }), p = say(t), n = turn(LIVE, t.state, {}), q = String(n.send.promptBlock), tale = look(LIVE, t.state, 'date_tale');
    return [t.state.vars.location === '마을 중심가' && t.state.vars.credits === s0.vars.credits - 20 && t.state.vars.a_int === s0.vars.a_int + 5 && p.includes('[데이트 중]') && p.includes(tale) && p.includes(P.out.date) && /단둘이 마을 중심가에/.test(p) && p.includes('데이트 — 마을 중심가') && q.includes('[데이트 중]') && !q.includes(tale) && t.state.vars.a_dated && t.state.vars.dates === 1, J([t.state.vars.location, t.state.vars.credits - s0.vars.credits, t.state.vars.a_int - s0.vars.a_int, tale])];
  });
  check('데이트 — 가 보고 싶어 하던 곳이면 더 오른다. 정제소로 돌아오면 끝난다', () => {
    const open = { town_nature: 5, town_leisure: 5, town_life: 5, town_industry: 5, credits: 900 }, s0 = withVars(REST, { date_who: P.name, date_at: P.out.love, ...open }), t = turn(LIVE, s0, { arm: ['date_go'] }), back = turn(LIVE, t.state, { changes: { location: '부엌' } }), n = turn(LIVE, back.state, {});
    return [t.state.vars.a_int - s0.vars.a_int === 8 && back.state.vars.date_on === '' && back.state.vars.date_day === P.name && !String(n.send.promptBlock).includes('[데이트 중]'), J([t.state.vars.a_int - s0.vars.a_int, back.state.vars.date_on])];
  });
  check('데이트 — 하루를 마치면 사진 한 장, 기분은 나들이와 견줘 큰 쪽만, 지난 하루에 적힌다', () => {
    const at = (v) => turn(LIVE, withVars(REST, { date_who: P.name, date_at: '호수 공원', town_nature: 1, a_mood: 40, trip: '언덕 전망대', ...v }), { arm: ['date_go'] }).state, d = at({}), s = turn(LIVE, d, { arm: ['sleep'] }), plain = turn(LIVE, withVars(d, { date_day: '', date_on: '' }), { arm: ['sleep'] }), photo = s.send.state.papers.now.find((x) => x.id === 'date_photo'), trip = look(LIVE, d, 'trip_mood');
    return [photo?.look === 'photo' && photo.title === '호수 공원' && /와|과/.test(photo.sub) && photo.photo.bg === 'bg.lake.day.clear' && photo.photo.people.length === 1 && photo.photo.people[0][0].startsWith(P.key) && !!photo.note && s.state.vars.a_mood - plain.state.vars.a_mood === Math.max(0, T.date.mood - trip) && look(LIVE, s.state, 'a_say').includes('호수 공원 데이트') && s.state.vars.location === '숙소' && s.state.vars.date_day === '' && !plain.send.state.papers.now.some((x) => x.id === 'date_photo'), J([photo, s.state.vars.a_mood - plain.state.vars.a_mood, trip, look(LIVE, s.state, 'a_say')])];
  });
  check('데이트 — 못 가는 까닭을 말한다', () => {
    const why = (v) => look(LIVE, withVars(REST, { date_who: P.name, date_at: '언덕 전망대', ...v }), 'date_why'), work = (() => { let s = MON({ a_bond: 2 }); for (let i = 0; i < 6 && ['휴식', ''].includes(look(LIVE, s, 'today_a')); i++) s = turn(LIVE, s, { arm: ['sleep'] }).state; return s; })();
    const g = [why({}), why({ date_who: '비움' }), why({ a_bond: 1 }), why({ a_dated: true }), why({ date_day: P.name }), why({ date_at: '해변' }), why({ date_at: '놀이공원', town_leisure: 4, credits: 10 }), why({ a_down: 1 }), why({ cast_on: true }), why({ bond_ask: '딴 사람' }), look(LIVE, withVars(work, { date_who: P.name, visit_kind: 0 }), 'date_why')];
    return [g[0] === '' && ['고른다', '친애부터', '이미', '이미', '열리지', '모자란다', '쉬어야', '방송', '딴 사람의 이야기', '일하는 날'].every((w, i) => g[i + 1].includes(w)), J(g)];
  });
  check('데이트 — 한 사람이 한 주에 한 번, 일요일 밤에 다시 열린다', () => { let s = withVars(REST, { a_dated: true }); const seen = []; for (let i = 0; i < 8; i++) { const w = look(LIVE, s, 'weekday'); s = turn(LIVE, withVars(s, { visit_kind: 0, visit_who: '', feed: 90 }), { arm: ['sleep'] }).state; seen.push(w + (s.vars.a_dated ? 1 : 0)); } return [seen.filter((x) => x.endsWith('0'))[0]?.[0] === '일', J(seen)]; });
  const NIGHTV = { a_bond: 3, a_int: 20, visit_kind: 2, visit_who: P.name, visit_no: 2 };
  check('밤에 찾아오기 — 하루 마감 대신 노크. 밤 열 시의 숙소, 하루는 아직이고, 다시 누르면 잔다', () => {
    const s0 = MON(NIGHTV), a = turn(LIVE, s0, { arm: ['sleep'] }), p = say(a), mid = turn(LIVE, a.state, {}), z = turn(LIVE, mid.state, { arm: ['sleep'] });
    return [look(LIVE, a.state, 'hour') === 22 && a.state.vars.location === '숙소' && look(LIVE, a.state, 'elapsed') === look(LIVE, s0, 'elapsed') && a.state.vars.feed === s0.vars.feed && a.state.vars.a_int === 23 && p.includes('[아직 잠들지 않았다]') && p.includes(P.out.night[1]) && !p.includes('[하루 마감]') && String(mid.send.promptBlock).includes('방에 와 있다') && !String(mid.send.promptBlock).includes(P.out.night[1]) && look(LIVE, z.state, 'elapsed') === look(LIVE, s0, 'elapsed') + 1 && z.state.vars.night_on === '' && !say(z).includes('[같이 맞은 아침]') && a.state.vars.knocks === 1, J([look(LIVE, a.state, 'clock'), a.state.vars.a_int, look(LIVE, z.state, 'elapsed')])];
  });
  check('밤에 찾아오기 — 상애면 이튿날 아침을 같이 맞는다(그 답에서만)', () => { const a = turn(LIVE, MON({ ...NIGHTV, a_bond: 4 }), { arm: ['sleep'] }), z = turn(LIVE, a.state, { arm: ['sleep'] }), n = turn(LIVE, withVars(z.state, { visit_kind: 0, visit_who: '' }), {}); return [say(z).includes('[같이 맞은 아침]') && say(z).includes(P.out.morn) && z.state.vars.morn_with === '' && !say(n).includes('[같이 맞은 아침]'), J(z.state.vars.morn_with)]; });
  check('밤에 찾아오기 — 못 오는 때: 연모 아래 · 쓰러짐 · 다른 사람과 데이트한 날 · 새벽', () => { const got = [{ a_bond: 2 }, { a_down: 2 }, { date_day: '딴 사람' }, { bond_ask: '딴 사람' }].map((v) => turn(LIVE, MON({ ...NIGHTV, ...v }), { arm: ['sleep'] }).state.vars.knocks); return [J(got) === '[0,0,0,0]', J(got)]; });
  check('낮에 찾아오기 — 정제소에 있는 낮에 한 번, 밀브룩에 나가 있거나 밤이면 안 온다', () => {
    const at = (hour, v = {}) => { const s = MON({ a_bond: 1, visit_kind: 1, visit_who: P.name, visit_no: 1, location: '관리 사무실', ...v }); s.vars.time_epoch += (hour - look(LIVE, s, 'hour')) * 60; return turn(LIVE, s, {}).state; }, hit = (s) => J(s.meta.pendingNotifies || []).includes(P.out.day[0].slice(0, 20)), a = at(11), again = turn(LIVE, a, {}).state;
    return [hit(a) && a.vars.visit_kind === 0 && a.vars.a_int === MON().vars.a_int + 2 && !hit(again) && !hit(at(7)) && !hit(at(20)) && !hit(at(11, { location: '광장' })) && !hit(at(11, { date_day: P.name })) && !hit(at(11, { a_down: 1 })), J([a.vars.visit_kind, a.vars.a_int])];
  });
  check('찾아오기 — 밤마다 굴린다: 낮 열에 하나 · 밤 열둘에 하나쯤, 될 사람만', () => {
    const n = SLEEPS(LIVE, MON({ ...Object.fromEntries(PEOPLE.slice(0, 3).map((p, i) => [`${p.id}_in`, true])), a_bond: 3, b_bond: 1 }), 400), day = n.filter((x) => x[0] === 1), nit = n.filter((x) => x[0] === 2 && x[1]), w = new Set(day.map((x) => x[1])), cold = SLEEPS(LIVE, MON({}), 60).filter((x) => x[1]);
    return [day.length > 20 && day.length < 62 && nit.length > 14 && nit.length < 54 && [...w].every((x) => PEOPLE.slice(0, 2).some((p) => p.name === x)) && w.size === Math.min(2, PEOPLE.length) && nit.every((x) => x[1] === P.name) && !cold.length, J([day.length, nit.length, [...w], cold.length])];
  });
  check('빨리 가기 — 건너뛴 날에는 아무도 안 온다', () => { const s0 = MON({ ...NIGHTV, a_bond: 3, feed: 200 }), on = engine.armFastForward(LIVE, s0, true), r = turn(LIVE, on.state, {}); return [on.armed && r.send.state.meta.ffRan?.days >= 1 && r.state.vars.knocks === 0 && !say(r).includes('[한밤의 방문]'), J([on.blocked, r.send.state.meta.ffRan, r.state.vars.knocks])]; });
  check('나들이 앱 — 둘이서 칸 둘과 떠나기, 친애 아래는 잠겨 있고 지금 단계를 말한다', () => { const V = SC.require('party'), view = V.partyView(S, withVars(REST, { a_bond: 1 }), { actionStates: [] }), t = view.tabs.find((x) => x.id === 'trip'), slot = t.slots.find((x) => x.var === 'date_who'), text = screen(S, withVars(REST, { a_bond: 1 }), 'trip', 'date_who'); return [t.slots.length === 3 && t.actions.some((a) => a.id === 'date_go') && /친애부터 — 지금은 친숙/.test(text) && text.includes('누구와 갈지 고른다'), text.slice(0, 700)]; });
}
/** 하루 마감만 거듭 — 밤마다 굴린 [때, 사람] */
function SLEEPS(bot, st, n) { let s = st; const out = []; for (let i = 0; i < n; i++) { const sleep = bot.actions.find((a) => a.id === 'sleep'), only = { ...bot, actions: [{ ...sleep, detours: undefined, effects: sleep.effects.slice(sleep.effects.findIndex((e) => e.set === 'morn_with')).filter((e) => /^(visit_|morn_with)/.test(e.set)).concat({ set: 'skip_min', expr: '1440' }) }] }; s = engine.sendPhase(only, (() => { const c = JSON.parse(J(s)); c.meta.armed.sleep = true; return c; })(), { rng: seededRng('v', i) }).state; out.push([s.vars.visit_kind, s.vars.visit_who]); } return out; }

console.log('━━ 💍 서약 ━━');
{
  const VW = require('./vow'), V = T.vow, party = SC.require('party'), P = PEOPLE[0], B2 = PEOPLE[1], say = (t) => String(t.send.promptBlock), keep = turnNo;   // 끝에서 turnNo를 되돌린다 — 뒤 시험의 굴림을 안 민다
  const LIVE = (() => { const q = JSON.parse(J(S)); delete q.rules.randomEvents; q.rules.events = q.rules.events.filter((e) => /^vow_seen$|^tie_seen$|^date_end$/.test(e.id)); return q; })();   // 서약 · 데이트 · 방문의 사건만 켠 봇
  // 상애를 가득 채웠고 반지가 하나 있는 월요일 아침, 관리 사무실
  const HAVE = { a_bond: 4, a_int: 100, it_ring: 1, vow_who: P.name, interest_paid: true, order_good: '우유', order_left: 0, day_seen: '', weather: '맑음', temp: 20, location: '관리 사무실', visit_kind: 0, visit_who: '' };
  const MON = (v = {}) => withVars(fresh(LIVE), { ...HAVE, ...v }), why = (v) => look(LIVE, MON(v), 'vow_why'), vow = (v = {}) => turn(LIVE, MON(v), { arm: ['vow_go'] });
  check('서약 — 사람마다 반지를 받는 모습 하나 · 낀 뒤의 버릇 하나. 길이가 맞고, 서로 다르고, 안 쓰기로 한 말이 없다', () => {
    const bad = PEOPLE.flatMap((p) => { const v = p.vow; if (!v) return [`${p.name}: 없음`];
      return [(v.scene.length > 110 || v.scene.length < 40) && '장면 길이 ' + v.scene.length, !v.scene.includes(p.name) && '장면에 이름', (v.wear.length > 64 || v.wear.length < 20) && '버릇 길이 ' + v.wear.length, v.wear.includes(p.name) && '버릇에 이름', /[.。]$/.test(v.wear) && '버릇 끝의 마침표', [v.scene, v.wear].some((x) => /[{}"“”]|\d살|아이처럼|어린|소녀|소년|낯섦|친숙|친애|연모|상애/.test(x)) && '안 쓰는 말'].filter(Boolean).map((x) => `${p.name}: ${x}`); });
    const all = PEOPLE.flatMap((p) => [p.vow?.scene, p.vow?.wear]);
    return [!bad.length && new Set(all).size === PEOPLE.length * 2 && VW.PLAIN({ name: '아즈키' }).scene.startsWith('아즈키는') && VW.PLAIN({ name: '슈엔' }).scene.startsWith('슈엔은'), J(bad)];
  });
  check('서약 — 못 건네는 까닭을 말한다: 고르기 · 없는 식구 · 상애 아래 · 덜 찬 마음 · 쉬어야 · 반지 · 방송 · 둘만의 장면 · 다른 사람과 있는 자리 · 이미', () => {
    const g = [why(), why({ vow_who: '비움' }), why({ vow_who: B2.name }), why({ a_bond: 3 }), why({ a_int: 99 }), why({ a_down: 2 }), why({ it_ring: 0 }), why({ it_ring: 0, way_ring: 1 }), why({ cast_on: true }), why({ bond_ask: '딴 사람' }), why({ date_on: '딴 사람' }), why({ night_on: '딴 사람' }), why({ pair_on: '딴 사람' }), why({ a_vow: true }), why({ vow_on: P.name })];
    const want = ['고른다', '없는 식구', '상애부터 건넬 수 있다 — 지금은 연모', '99 / 100', '쉬어야', '반지가 없다', '오는 중', '방송', '딴 사람의 이야기', '데이트', '방에', '일하는', '이미 반지를', '오늘은 이미'];
    return [g[0] === '' && want.every((w, i) => g[i + 1].includes(w)) && why({ date_on: P.name, date_day: P.name }) === '' && why({ pair_on: P.name }) === '' && !canDo(LIVE, MON({ it_ring: 0 }), 'vow_go') && canDo(LIVE, MON(), 'vow_go'), J(g)];
  });
  check('서약 — 반지는 상애가 된 사람 수만큼만 맞춘다. 값은 간식 · 용품 줄에 적히고, 이튿날 아침 택배로 온다', () => {
    const buy = (st) => { const r = party.applyUpgrade(LIVE, st, 'way_ring'); return r.ok ? withVars(st, r.changes) : null; }, rich = { credits: 5000, it_ring: 0, wk_gift: 0 };
    const none = buy(MON({ ...rich, a_bond: 3 })), poor = buy(MON({ ...rich, credits: V.ring - 1 })), one = buy(MON(rich)), again = one && buy(one), early = buy(MON({ ...rich, a_int: 5 })), both = buy(buy(MON({ ...rich, b_in: true, b_bond: 4 }))), third = both && buy(both);
    const n = turn(LIVE, one, { arm: ['sleep'] }).state.vars, home = say(turn(LIVE, turn(LIVE, one, { arm: ['sleep'] }).state, {}));
    return [!none && !poor && one.vars.credits === 5000 - V.ring && one.vars.wk_gift === V.ring && one.vars.way_ring === 1 && !again && !!early && both?.vars.way_ring === 2 && !third && n.it_ring === 1 && n.way_ring === 0 && n.parcel.includes('서약 반지 1개') && home.includes('오늘 아침 온 택배: 서약 반지 1개'), J([!!none, !!poor, one?.vars.credits, !!again, !!early, both?.vars.way_ring, !!third, n.it_ring, n.parcel])];
  });
  check('서약 — 건네면 반지가 하나 줄고 서약한 사이가 된다. 그 사람 기분이 오르고, 그 답이 서약의 자리다(그 사람의 글은 첫 장면에만)', () => {
    const t = vow({ a_mood: 50 }), p = say(t), q = say(turn(LIVE, t.state, {})), v = t.state.vars;
    return [v.it_ring === 0 && v.a_vow === true && v.a_vday === '2187-4-2' && v.a_mood === 50 + V.mood && v.a_int === 100 && v.a_bond === 4 && v.vow_on === P.name && v.vow_who === '비움' && v.vow_new === false && p.includes('작은 상자를 꺼냈다') && p.includes('[서약의 자리] 매니저가 아즈키에게') && p.includes(P.vow.scene) && p.includes('유저가 정한다') && p.includes('매니저와는 서약(100/100)')
      && q.includes('[서약한 날] 오늘 매니저와 아즈키가') && !q.includes('[서약의 자리]') && !q.includes(P.vow.scene) && !q.includes('[서약] 매니저와') && look(LIVE, t.state, 'vow_why').includes('오늘은 이미') && look(LIVE, t.state, 'a_tie') === '서약' && look(LIVE, t.state, 'vow_n') === 1, J([v.it_ring, v.a_vow, v.a_vday, v.a_mood, v.vow_on]) + p.slice(p.indexOf('[서약의 자리]'), p.indexOf('[서약의 자리]') + 300)];
  });
  check('서약 — 증서 한 장: 날짜와 자리 · 그 사람의 이름과 사진. 어디서 건네든 사진의 배경 그림이 있다', () => {
    const cert = (v) => vow(v).send.state.papers.now.find((x) => x.id === 'vow_cert'), c = cert(), out = cert({ location: '놀이공원', date_on: P.name, date_day: P.name, town_leisure: 5 });
    const have = new Set([...BG_NAMES, ...TOWN_BG, ...STAR_NAMES]), miss = S.vars.find((x) => x.id === 'location').enum.map((at) => look(LIVE, MON({ vow_at: at }), 'vow_bg')).filter((n) => !have.has(n));
    return [c?.look === 'cert' && c.title === '서약 증서' && c.sub.includes('4월 2일') && c.sub.includes('관리 사무실') && c.amount === P.name && c.seal === '서약' && c.photo.bg === 'bg.office.day.clear' && c.photo.people.length === 1 && c.photo.people[0][0].startsWith(P.key) && out.photo.bg === 'bg.amusement_park.day.clear' && out.sub.includes('놀이공원')
      && !miss.length && J([...VW.ONE].sort()) === J([...BG_ONE].sort()) && S.papers.items.length <= 40, J([c, miss])];
  });
  check('서약 — 그날 밤 하루 마감을 누르면 그 사람이 방문을 두드리고 아침을 같이 맞는다. 자고 나면 [서약] 한 줄이 남는다', () => {
    const t = vow(), a = turn(LIVE, t.state, { arm: ['sleep'] }), z = turn(LIVE, a.state, { arm: ['sleep'] }), n = turn(LIVE, withVars(z.state, { visit_kind: 0, visit_who: '' }), {}), p = say(n);
    return [t.state.vars.visit_kind === 2 && t.state.vars.visit_who === P.name && say(a).includes('[아직 잠들지 않았다]') && say(a).includes('[서약한 날] 오늘') && a.state.vars.night_on === P.name && say(z).includes('[같이 맞은 아침]') && z.state.vars.vow_on === '' && z.state.vars.a_vow === true
      && p.includes('[서약] 매니저와 반지를 나눈 사람이다') && p.includes(`${P.name} — ${P.vow.wear}`) && !p.includes('[서약의 자리]') && !p.includes('[서약한 날]') && p.includes('매니저와는 서약('), J([t.state.vars.visit_kind, a.state.vars.night_on, z.state.vars.vow_on]) + p.slice(p.indexOf('[서약]'), p.indexOf('[서약]') + 160)];
  });
  check('서약 — 벌써 방에 와 있는 밤에 건네면 다시 두드리지 않는다. 하루 마감을 누르면 그대로 자고 아침을 같이 맞는다', () => {
    const t = vow({ night_on: P.name, location: '숙소', time_epoch: fresh(LIVE).vars.time_epoch + 15 * 60 }), z = turn(LIVE, t.state, { arm: ['sleep'] });
    return [t.state.vars.a_vow && t.state.vars.visit_kind === 0 && t.state.vars.visit_who === '' && !say(z).includes('[아직 잠들지 않았다]') && say(z).includes('[같이 맞은 아침]') && look(LIVE, z.state, 'elapsed') === look(LIVE, t.state, 'elapsed') + 1, J([t.state.vars.visit_kind, look(LIVE, t.state, 'clock'), look(LIVE, z.state, 'clock')])];
  });
  check('서약 — 금 업적은 건넨 그 답이 아니라 그 장면이 끝난 뒤에 이뤄진다. 식구들이 알아채는 한 줄은 다음 답에 실린다', () => {
    const s0 = MON(); delete s0.ach.got.vowed; const t = turn(LIVE, s0, { arm: ['vow_go'] }), n = turn(LIVE, t.state, {});
    return [!say(t).includes('[큰일]') && !t.send.state.ach.got.vowed && !!t.state.ach.got.vowed && say(n).includes('[큰일] 매니저가 한 사람에게 반지를 건네고 서약했다') && !say(turn(LIVE, n.state, {})).includes('[큰일]'), J([!!t.send.state.ach.got.vowed, !!t.state.ach.got.vowed])];
  });
  check('서약 — 서약한 사람이 만드는 날의 상급 확률만 4%p 오른다', () => { const s = MON({ b_in: true }), w = withVars(s, { a_vow: true }), up = look(LIVE, w, 'a_hi') - look(LIVE, s, 'a_hi'), other = look(LIVE, w, 'b_hi') - look(LIVE, s, 'b_hi'); return [up === V.hi && other === 0, J([up, other])]; });
  check('서약 — 서약한 날이 달력에 적히고, 100일과 해마다 돌아오는 날 밤에 그 사람 기분이 오른다', () => {
    const base = { a_vow: true, a_mood: 50, b_in: true, b_mood: 50 }, ids = (v) => J(look(LIVE, MON({ ...base, ...v }), 'day_ids')), night = (v) => turn(LIVE, MON({ ...base, ...v }), { arm: ['sleep'] }).state.vars;
    const plain = night({ a_vday: '2187-1-1' }), d100 = night({ a_vday: '2186-12-23' }), year = night({ a_vday: '2186-4-2' }), marks = S.calendar.marks.filter((m) => /^(vow|v100)_/.test(m.id || '')), line = say(turn(LIVE, MON({ ...base, a_vday: '2186-4-2' }), {}));
    return [ids({ a_vday: '2186-12-23' }).includes('v100_a') && ids({ a_vday: '2186-4-2' }).includes('vow_a') && !ids({ a_vday: '2186-4-2', a_vow: false }).includes('vow_a') && !ids({ a_vday: '2187-4-2' }).includes('vow_a') && d100.a_mood - plain.a_mood === V.day && year.a_mood - plain.a_mood === V.day && d100.b_mood === plain.b_mood
      && marks.length === READY.length * 2 && marks[0].first === '아즈키와 서약' && line.includes('아즈키와 서약한 날') && S.calendar.marks.length <= 160, J([ids({ a_vday: '2186-12-23' }), ids({ a_vday: '2186-4-2' }), d100.a_mood - plain.a_mood, year.a_mood - plain.a_mood, marks.length]) + line.slice(line.indexOf('달력:'), line.indexOf('달력:') + 90)];
  });
  check('서약 — 인연 앱 안의 탭: 건넬 사람 · 반지 맞추기 · 건네기. 잠긴 사람은 까닭이 보이고, 홈의 할 일에 뜬다', () => {
    const s = MON({ b_in: true, b_bond: 2, credits: 3000 }), app = screen(LIVE, s, 'vow', 'vow_who'), bonds = screen(LIVE, s, 'bonds'), home = screen(LIVE, s), hint = screen(S, sunday(S, { a_bond: 4, a_int: 100 })), week = screen(LIVE, MON({ it_ring: 0 })), done = screen(LIVE, vow().state, 'vow', 'vow_who'), tab = S.party.tabs.find((x) => x.id === 'vow');
    return [app.includes('반지를 건넬 사람') && app.includes('서약 반지') && app.includes('맞추기') && app.includes('반지 건네기') && app.includes('🔒 카나타') && app.includes('상애부터 — 지금은 친애') && app.includes('아직 없는 식구') && app.includes('아직 없다') && app.includes('다음 입력에 반지를 건넨다 — 관리 사무실에서') && bonds.includes('서약')
      && home.includes('💍 반지가 있다 — 아즈키에게') && hint.includes('상애의 마음이 가득 찼다') && !week.includes('상애의 마음이 가득 찼다') && done.includes('💍 반지를 나눈 사이') && done.includes('오늘은 이미 서약했다') && tab.under === 'bonds' && !/undefined|NaN|[{}]/.test(app + done + home + hint), app.slice(0, 600)];
  });
  check('서약 — 하던 판에 덮으면: 상애를 가득 채워 둔 사람에게 바로 건넬 수 있고, 인연 앱은 전처럼 그 사람을 부르지 않는다', () => {
    const old = JSON.parse(J(fresh(S, { a_bond: 4, a_int: 100 }))); for (const k of Object.keys(old.vars)) if (/vow|_vday$|_ring$/.test(k)) delete old.vars[k];
    const s = turn(LIVE, engine.reconcileState(S, old), {}).state, tie = String(engine.sendPhase(LIVE, s, { rng: seededRng('t', 1, 's') }).promptBlock);
    return [s.vars.a_vow === false && s.vars.it_ring === 0 && look(S, s, 'vow_full') === P.name && look(S, s, 'bond_ready') === '' && look(S, s, 'vow_n') === 0 && look(S, s, 'a_tie') === '상애' && !tie.includes('할 이야기가 있는 듯') && !tie.includes('[서약]'), J([s.vars.a_vow, look(S, s, 'vow_full'), look(S, s, 'a_tie')])];
  });
  turnNo = keep;
}

console.log('━━ 🫂 식구 사이의 사건 ━━');
{
  const FK = require('./folk'), F = T.folk, { evaluate } = SC.require('expr'), [A, B] = PEOPLE, all = Object.fromEntries(PEOPLE.map((p) => [`${p.id}_in`, true]));
  const still = (id) => { const q = JSON.parse(J(S)); q.rules.randomEvents.table = q.rules.randomEvents.table.filter((e) => e.id === id); q.rules.events = q.rules.events.filter((e) => e.id === 'duel_wish'); return q; };
  /** 식구 모두 · 사건 하나만 든 봇의 월요일 아침 — 화요일에 터뜨린 것까지. 뽑히는 사람은 only로 좁힌다 */
  const stage = (id, v = {}) => {
    const bot = still(id);
    // 이 시험은 사건 하나만 일으킨다. 낮 방문을 뽑으면 식구 사건이 정상적으로 쉬므로, 시험용 밤에는 방문을 뽑지 않는다.
    bot.actions.find((a) => a.id === 'sleep').effects.find((e) => e.set === 'visit_kind').expr = '0';
    const s0 = fresh(bot, { ...all, interest_paid: true, order_good: '우유', order_left: 0, day_seen: '', credits: 900, feed: 200, power: 100, weather: '맑음', temp: 20, ...MILD, re_gauge_folk: 99, ...v }), st = turn(bot, s0, { arm: ['sleep'] }).state; return { bot, st, ev: engine.pendingChoiceEvent(bot, st) };
  };
  const choose = (bot, st, n, opt = {}) => { const s = JSON.parse(J(st)); const picked = engine.pickChoice(bot, s, n - 1); if (!picked.ok) throw new Error(picked.reason); s.meta.pendingChoicePick = n - 1; return turn(bot, s, opt); };
  const idOf = (name) => PEOPLE.find((p) => p.name === name)?.id, diff = (a, b, k) => b.vars[k] - a.vars[k], sleeps = (bot, st, n, see = () => {}) => { let s = st; for (let i = 0; i < n; i++) { const t = turn(bot, s, { arm: ['sleep'] }); s = t.state; see(t, i); } return s; };

  check('사람마다의 글 — 다섯 줄과 톡 둘. 이름이 들고, 길이가 맞고, 숫자와 나이 이야기가 없다', () => {
    const bad = PEOPLE.flatMap((p) => { const k = p.kin; if (!k) return [`${p.name}: 없음`]; const five = ['envy', 'tiff', 'alone', 'cook', 'gift'].map((x) => k[x]), every = [...five, ...k.talk];
      return [five.some((x) => !x || x.length < 20 || x.length > 84) && '길이 ' + five.map((x) => x?.length), five.some((x) => !x.includes(p.name)) && '이름', k.talk.length !== 2 && '톡 수', !k.talk[0].includes('{other') && '상대', every.some((x) => /\d|살 |나이|아이들|어린/.test(x)) && '숫자나 나이', new Set(every).size !== 7 && '겹침'].filter(Boolean).map((x) => `${p.name}: ${x}`); });
    return [!bad.length && ![...FK.CAUSES, ...FK.WISH.flat()].some((x) => /\d/.test(x)), J(bad)];
  });
  check('뽑기 — 될 사람 가운데 고루, 둘이면 서로 다른 사람이고, 못 할 사람은 안 나온다', () => {
    const can = PEOPLE.filter((p) => !['c', 'd'].includes(p.id)).map((p) => p.name), N = Math.max(160, can.length * 16), n = {}, same = [];   // 한 사람에 열여섯 번꼴 — 사람이 늘어도 「여덟 번은 넘게」가 같은 뜻이게
    for (let i = 0; i < N; i++) { const { st } = stage('feud', { c_down: 3, d_in: false }); n[st.vars.ev_a] = (n[st.vars.ev_a] || 0) + 1; if (!st.vars.ev_a || !st.vars.ev_b || st.vars.ev_a === st.vars.ev_b) same.push(i); }
    return [!same.length && can.every((x) => n[x] >= 8) && Object.keys(n).length === can.length, J([n, same.length])];
  });
  check('질투 — 다른 사람과 따로 만난 이레 안에, 연모부터. 만난 적이 없거나 오래됐거나 약속이 있으면 안 온다', () => {
    const w = S.rules.randomEvents.table.find((e) => e.id === 'jealous').when, on = (v) => !!evaluate(w, engine.makeLookup(S, fresh(S, { a_in: true, b_in: true, day_seen: '', a_bond: 3, b_bond: 3, fav_who: B.name, fav_day: 1, ...v }).vars), null);
    const g = [on({}), on({ fav_who: '' }), on({ a_bond: 2 }), on({ pledge: A.name }), on({ fav_who: A.name, b_bond: 2 }), on({ time_epoch: fresh(S).vars.time_epoch + 9 * 1440 })]; return [J(g) === J([true, false, false, false, false, false]), J(g)];
  });
  const envy = (v = {}) => stage('jealous', { ...Object.fromEntries(PEOPLE.map((p) => [`${p.id}_bond`, 0])), a_bond: 3, a_int: 20, a_mood: 60, fav_who: B.name, fav_at: '놀이공원', fav_day: 1, ...v });
  check('질투 — 약속하고 두 주 안에 데이트를 가면 지킨 것이다(친밀도와 기분이 더 오른다)', () => {
    const { bot, st, ev } = envy(), a = choose(bot, st, 1).state, go = (s, who) => { const t = JSON.parse(J(s)); Object.assign(t.vars, { [`${idOf(who)}_bond`]: 3, [`${idOf(who)}_rest`]: '3일', date_who: who, date_at: '언덕 전망대' }); return turn(bot, t, { arm: ['date_go'] }); };
    const x = go(a, A.name), y = go(a, B.name), p = String(x.send.promptBlock);
    const g = [ev.choices[0].label.includes(`${A.name}와 둘이서`), a.vars.pledge, a.vars.pledge_left, x.state.vars.pledges, x.state.vars.pledge, p.includes('[지킨 약속]'), diff(a, x.state, 'a_int') - T.date.int, x.state.vars.fav_who, y.state.vars.pledges, y.state.vars.pledge, String(y.send.promptBlock).includes('[지킨 약속]')];
    return [J(g) === J([true, A.name, F.jealous.vow.days, 1, '', true, F.jealous.vow.int, A.name, 0, A.name, false]), J(g)];
  });
  check('질투 — 두 주가 지나면 약속이 깨지고, 그 아침의 글이 안다. 재촉하는 톡은 사흘 전에', () => {
    const { bot, st } = envy(); let at = 0, line = ''; delete bot.actions.find((x) => x.id === 'sleep').detours; const a = choose(bot, st, 1).state, nag = S.messenger.notices.find((n) => n.id === 'a_vow').when, tell = [];
    let m = null; const end = sleeps(bot, a, 15, (t, i) => { const q = String(t.send.promptBlock); if (!at && q.includes('약속을 못 지켰다')) { at = i + 1; line = q; m = t.send.state.vars.a_int; } if (evaluate(nag, engine.makeLookup(bot, t.state.vars), null)) tell.push(t.state.vars.pledge_left); });
    return [at === F.jealous.vow.days && line.includes('[밤사이 식구 소식]') && end.vars.pledge === '' && end.vars.kin_news === '' && m === a.vars.a_int - F.jealous.vow.broke.int && J(tell) === J([3, 2, 1]), J([at, end.vars.pledge, m, a.vars.a_int, tell])];
  });
  check('빨리 가기 — 나들이 약속의 마지막 날 아침에 선다. 그날은 까닭을 적고 안 걸리며, 다녀오면 다시 걸린다 (rev 68)', () => {
    const bot = still('jealous'), wa = (s) => s + ((s.charCodeAt(s.length - 1) - 0xac00) % 28 > 0 ? '과' : '와'), why = `${wa(A.name)} 약속한 나들이가 오늘까지다`;
    const at = (left, v = {}) => fresh(bot, { b_in: true, interest_paid: true, order_good: '우유', order_left: 0, day_seen: '', credits: 900, feed: 200, power: 100, weather: '맑음', temp: 20, ...MILD, a_bond: 3, a_int: 20, pledge: A.name, pledge_no: 1, pledge_left: left, ...v });
    const ff = (s) => { const on = engine.armFastForward(bot, s, true); if (!on.armed) throw new Error(on.blocked); return turn(bot, on.state, {}); }, ran = (t) => { const r = t.send.state.meta.ffRan || {}; return [r.days, r.stop, r.to]; };
    const near = ff(at(3)), far = ff(at(9)), none = ff(at(0, { pledge: '' })), last = engine.armFastForward(bot, at(1), true), again = engine.armFastForward(bot, near.state, true);
    const kept = turn(bot, withVars(near.state, { a_week: ['수:휴식'], date_who: A.name, date_at: '언덕 전망대' }), { arm: ['date_go'] }), free = engine.armFastForward(bot, kept.state, true);
    const find = (o, f, out = []) => { if (o && typeof o === 'object') { if (f(o)) out.push(o); for (const x of Object.values(o)) find(x, f, out); } return out; }, sees = (t, s) => !!t && !!evaluate(t.when, engine.makeLookup(bot, s.vars), null);
    const [soon, today] = ['일 남았다', '오늘까지다'].map((w) => find(S, (o) => typeof o.text === 'string' && o.text.includes('약속한 나들이 — ') && o.text.includes(w))[0]);
    const g = [ran(near), near.state.vars.pledge, near.state.vars.pledge_left, near.state.vars.a_int, String(near.send.promptBlock).includes(`멈췄다 — ${why} (빨리 가기 풀림)`), look(bot, near.state, 'todo_line'), ran(far), far.state.vars.pledge_left, ran(none),
      last.armed, String(last.blocked), again.armed, kept.state.vars.pledge, kept.state.vars.pledges, free.armed, [sees(today, near.state), sees(soon, near.state), sees(today, far.state), sees(soon, far.state), today?.tone]];
    return [J(g) === J([[2, 'crisis', '수'], A.name, 1, 20, true, '나들이 약속이 오늘까지', [6, 'settle', '일'], 3, [6, 'settle', '일'], false, `지금은 건너뛸 수 없어요 — ${why}`, false, '', 1, true, [true, false, false, true, 'warn']]), J(g)];
  });
  check('등급 내기 — 점수는 일한 날의 평균, 토요일 밤에 결판이 나고 종이가 나오고, 일요일에 이긴 쪽이 부탁한다', () => {
    const { bot, st } = stage('duel', { a_job: '우유', b_job: '꿀', ...Object.fromEntries(PEOPLE.slice(2).map((p) => [`${p.id}_job`, '농장'])), a_rest: '0일', b_rest: '2일' }), a = choose(bot, st, 1).state; Object.assign(a.vars, { duel_a: A.name, duel_b: B.name });
    const pts = F.duel.point, sum = { a: [], b: [] }, days = []; let paper = null, wish = null, talk = '';
    let s = a; for (let i = 0; i < 6 && !wish; i++) { const was = look(bot, s, 'weekday'); s = turn(bot, s, { arm: ['sleep'] }); const mid = s.send.state; for (const k of ['a', 'b']) if (mid.vars[`${k}_res`] !== '—' && was !== '일') sum[k].push(pts[mid.vars[`${k}_res`]] || 0); if (mid.papers.now.some((x) => x.id === 'duel')) { paper = mid.papers.now.find((x) => x.id === 'duel'); talk = String(s.send.promptBlock); days.push(was); } s = s.state; if (s.meta.pendingChoice?.id === 'duel_wish') wish = engine.pendingChoiceEvent(bot, s); }
    const avg = (l) => Math.round(l.reduce((x, y) => x + y, 0) / l.length), pa = avg(sum.a), pb = avg(sum.b), won = pa === pb ? '비김' : (pa > pb ? A.name : B.name);
    return [J(days) === J(['토']) && J(paper.bars.map((x) => x.slice(0, 2))) === J(pa > pb ? [[B.name, pb], [A.name, pa]] : [[A.name, pa], [B.name, pb]]) && paper.total[1] === won && talk.includes('등급 내기가 끝났다') && (won === '비김' ? !wish : wish?.notify.includes(won)) && s.vars.duels === 1 && !s.vars.duel_on, J([days, paper?.bars, won, wish?.choices.map((c) => c.label)])];
  });
  check('등급 내기 — 부탁 셋은 적힌 값 그대로, 돈이 모자라면 잠긴다. 비기면 부탁이 없다. 월 · 화 · 수에만 건다', () => {
    const bot = still('duel'), at = (no, v = {}) => { const s = fresh(bot, { ...all, credits: 500, duel_ask: A.name, ev_no: no, a_mood: 50, a_int: 20, ...v }); s.meta.pendingChoice = { id: 'duel_wish', turn: s.meta.turn }; return s; };
    const g = F.duel.cost.map((c, i) => { const s = at(i + 1), r = choose(bot, s, 1).state; return [diff(s, r, 'credits') + c, diff(s, r, 'a_int') - F.duel.win.int, diff(s, r, 'a_mood') - F.duel.win.mood].every((x) => x === 0); }), lock = engine.pickChoice(bot, at(1, { credits: 10 }), 0).ok, free = engine.pickChoice(bot, at(3, { credits: 0 }), 0).ok;
    const even = turn(bot, fresh(bot, { ...all, duel_won: '비김' })).state.meta.pendingChoice, w = S.rules.randomEvents.table.find((e) => e.id === 'duel').when, day = [0, 1, 2, 3, 4, 5].map((k) => !!evaluate(w, engine.makeLookup(S, fresh(S, { ...all, day_seen: '', time_epoch: fresh(S).vars.time_epoch + k * 1440 }).vars), null));
    return [g.every(Boolean) && !lock && free && !even && J(day) === J([true, true, true, false, false, false]), J([g, lock, free, even, day])];
  });
  check('다툼 — 들어 주거나 푸딩을 건네면 그 자리에서, 두면 이틀이나 사흘 밤 서먹하다가 풀린다', () => {
    const { bot, st, ev } = stage('feud'), a = idOf(st.vars.ev_a), b = idOf(st.vars.ev_b), one = choose(bot, st, 1).state, two = choose(bot, st, 2).state, U = F.feud;
    const now = [diff(st, one, `${a}_mood`), diff(st, one, `${b}_int`), one.vars.peaces, diff(st, two, 'credits'), diff(st, two, `${b}_mood`), two.vars.feud_left], left = choose(bot, st, 3).state, seen = [];
    let end = 0; const s = sleeps(bot, left, 4, (t, i) => { const q = String(t.send.promptBlock); seen.push(q.includes('[서먹한 둘]')); if (q.includes('밤사이 둘이서 풀었다')) end = i + 1; });
    return [J(now) === J([U.listen.mood, U.listen.int, 1, -U.pudding.cost, U.pudding.mood, 0]) && ev.notify.includes(st.vars.ev_a) && [2, 3].includes(left.vars.feud_left) && end === left.vars.feud_left && J(seen) === J([0, 1, 2, 3].map((i) => i + 1 < end)) && s.vars.peaces === 1, J([now, left.vars.feud_left, end, seen])];
  });
  check('요리 대결 — 각자 좋아하는 재료로, 쓴 만큼 빠지고, 고른 사람이 오른다. 재료나 부엌이 없으면 안 온다', () => {
    const food = { upg_kitchen: 1, bean: 9, beet: 9, veg: 9, egg: 9, meat: 9 }, { bot, st } = stage('cookoff', food), LARD = { 콩: 'bean', 사탕무: 'beet', 채소: 'veg', 계란: 'egg', 고기: 'meat' }, [p, q] = [st.vars.ev_a, st.vars.ev_b].map((n) => PEOPLE.find((x) => x.name === n));
    const night = turn(still('duel'), fresh(still('duel'), { ...all, ...food, interest_paid: true, order_good: '우유', order_left: 0, day_seen: '', credits: 900, feed: 200, power: 100, weather: '맑음', temp: 20, ...MILD }), { arm: ['sleep'] }).state, used = Object.values(LARD).reduce((n, v) => n + night.vars[v] - st.vars[v], 0);
    const r = choose(bot, st, 2).state, w = S.rules.randomEvents.table.find((e) => e.id === 'cookoff').when, on = (v) => !!evaluate(w, engine.makeLookup(S, fresh(S, { ...all, ...food, day_seen: '', ...v }).vars), null);
    return [used === 2 * F.cookoff.food && diff(st, r, `${q.id}_mood`) === F.cookoff.win.mood && diff(st, r, `${p.id}_mood`) === -F.cookoff.lose && diff(st, r, `${q.id}_int`) === F.cookoff.win.int && r.vars.cookoffs === 1 && on({}) && !on({ upg_kitchen: 0 }) && !on({ bean: 0, beet: 0, veg: 0, egg: 3, meat: 0 }), J([p.name, q.name, used])];
  });
  check('서운함 — 이야기 못 한 날을 센다. 말을 걸거나 데이트하면 0부터, 이레가 차면 온다', () => {
    const bot = still('lonely'), s0 = fresh(bot, { ...all, a_bond: 1, interest_paid: true, order_good: '우유', order_left: 0, day_seen: '', credits: 900, feed: 200, power: 100, ...MILD }), a = turn(bot, s0, { arm: ['sleep'], changes: {} }).state, b = turn(bot, withVars(a, { a_care: 2 }), { arm: ['sleep'] }).state, c = turn(bot, withVars(a, { date_day: B.name }), { arm: ['sleep'] }).state;
    const w = S.rules.randomEvents.table.find((e) => e.id === 'lonely').when, on = (v) => !!evaluate(w, engine.makeLookup(S, fresh(S, { ...all, day_seen: '', ...v }).vars), null), { st, bot: q } = stage('lonely', { b_lone: 8, b_bond: 0, b_int: 30 }), r = choose(q, st, 1).state;   // 단계 0 · 친밀도 30 = 서운해할 만큼은 가깝고 낮에 찾아오지는 못하는 사이. 단계 1로 두면 열에 한 번 굴려지는 「찾아오기」에 걸린 판에서 이 사건이 안 온다(사람 수가 바뀌면 굴림이 바뀐다 — rev 57에서 걸림)
    const g = [a.vars.a_lone, b.vars.a_lone, b.vars.b_lone, c.vars.b_lone, on({ a_lone: 6, a_bond: 1 }), on({ a_lone: 7, a_bond: 1 }), on({ a_lone: 9, a_bond: 0, a_int: 5 }), st.vars.ev_a, r.vars.b_lone, diff(st, r, 'b_int')];
    return [J(g) === J([1, 0, 2, 0, false, true, false, B.name, 0, F.lonely.visit.int]), J(g)];
  });
  check('⏩ — 건너뛴 날에는 안 오고 멈추지도 않는다. 걸어 둔 내기는 그동안에도 겨뤄져 일요일에 결판이 나 있다', () => {
    const bot = JSON.parse(J(S)); bot.rules.randomEvents.table = bot.rules.randomEvents.table.filter((e) => e.stream); bot.rules.events = bot.rules.events.filter((e) => e.id === 'duel_wish');
    const s0 = fresh(bot, { ...all, interest_paid: true, order_good: '우유', order_left: 0, day_seen: '', credits: 900, feed: 200, power: 100, ...MILD, re_gauge_folk: 97, duel_on: true, duel_a: A.name, duel_b: B.name, a_job: '우유', b_job: '꿀', ...Object.fromEntries(PEOPLE.map((p) => [`${p.id}_cond`, 90])), bean: 30, beet: 30, veg: 30, egg: 30, meat: 30 }), t = turn(bot, s0, { ff: true }), v = t.send.state.vars;
    return [t.send.state.meta.ffRan.stop === 'settle' && v.re_gauge_folk === 97 && !v.duel_on && v.duel_won !== '' && String(t.send.promptBlock).includes('등급 내기가 끝났다') && (v.duel_won === '비김' || t.state.meta.pendingChoice?.id === 'duel_wish'), J([t.send.state.meta.ffRan, v.re_gauge_folk, v.duel_won, t.state.meta.pendingChoice])];
  });
  check('하던 채팅 — 새 변수는 비어 있고, 걸려 있던 옛 카탈로그 갈림길은 조용히 풀린다', () => {
    const old = JSON.parse(J(fresh(S, { a_int: 40 }))); for (const k of Object.keys(old.vars)) if (/^(ev_|one_who|kin_|fav_|pledge|duel_|duels|feud_|peaces|cookoffs|re_.*_folk)|_lone$/.test(k)) delete old.vars[k]; old.meta.pendingChoice = { id: 'a_catalog', turn: 3 }; old.meta.eventLastAt = { a_nightmare: 5 };
    const s = turn(Q0(), engine.reconcileState(S, old), {}).state, p = String(engine.sendPhase(S, s, { rng: seededRng('t', 1, 's') }).promptBlock);
    return [!s.meta.pendingChoice && s.vars.feud_left === 0 && s.vars.pledge === '' && s.vars.re_gauge_folk === 0 && !/\[(이번 일의 결|서먹|약속|등급 내기|밤사이)/.test(p), J([s.meta.pendingChoice, s.vars.re_gauge_folk])];
  });
}

console.log('━━ 🎵 배경음악 ━━');
{
  const vn = SC.require('vn'), B = SC.require('bgm'), cfg = vn.vnConfig(TWO), T0 = SC.require('time').EPOCH_KEY, tune = (vars, { hour = 9, day = 0 } = {}) => { const st = fresh(TWO, vars); st.vars[T0] = Math.floor(st.vars[T0] / 1440) * 1440 + day * 1440 + hour * 60; const t = vn.stateScene(TWO, cfg, st, { makeLookup: engine.makeLookup, mapView: SC.require('map').mapView }).tune, n = (i) => (i < 0 ? '—' : cfg.bgm[i].name.replace('bgm_', '')); return `${n(t.base)}/${n(t.hot)}`; };
  const TOWN_ONLY = require('./village').LIST.map((p) => p.name).find((x) => !TRIPS.some((t) => t.name === x));
  check('배경음악 — 때 · 날씨 · 장소에 맞는 곡', () => {   // day 0 = 4월 2일 월요일
    const sunny = { weather: '맑음' }, want = [
      [{ ...sunny }, {}, 'day'], [sunny, { day: 1 }, 'day2'], [sunny, { day: 2 }, 'day3'], [{ weather: '흐림' }, { day: 3, hour: 16 }, 'day'],
      [sunny, { hour: 17 }, 'night2'], [sunny, { day: 1, hour: 2 }, 'night2'], [sunny, { day: 1, hour: 22 }, 'night'], [sunny, { day: 2, hour: 4 }, 'night'], [sunny, { day: 2, hour: 17 }, 'night2'],
      [{ weather: '비' }, {}, 'rain'], [{ weather: '비' }, { hour: 21 }, 'rain'], [{ weather: '비', location: '해변' }, {}, 'rain'],
      [{ ...sunny, location: '호수 공원' }, {}, 'trip'], [{ ...sunny, location: '해변' }, { day: 6 }, 'trip'], [{ ...sunny, location: '호수 공원' }, { hour: 19 }, 'night2'], [{ ...sunny, location: TOWN_ONLY }, {}, 'town'],
      [sunny, { day: 6 }, 'town'], [{ weather: '눈' }, {}, 'winter'], [sunny, { day: 260 }, 'winter'],
      [{ ...sunny, owed: 90 }, {}, 'hard'], [{ ...sunny, owed: 90 }, { day: 6 }, 'town'], [{ ...sunny, owed: 90 }, { hour: 20 }, 'night2'], [{ ...sunny, a_down: 2 }, { day: 1 }, 'hard'], [{ ...sunny, b_in: false, b_down: 2 }, { day: 1 }, 'day2'],
    ].filter(([v, o, w]) => tune(v, o) !== w + '/close').map(([v, o, w]) => J([v, o, w, tune(v, o)]));
    const first = (hour) => { const st = arrive(TWO); st.vars[T0] += (hour - 8) * 60; const t = vn.stateScene(TWO, cfg, st, { makeLookup: engine.makeLookup, mapView: SC.require('map').mapView }).tune; return cfg.bgm[t.base].name; };
    return [!want.length && tune({ ...sunny, cast_on: true }, { hour: 19 }) === 'live/—' && J([first(8), first(16), first(20)]) === J(['bgm_start', 'bgm_start', 'bgm_night']), want.join(' ') + J([first(8), first(16), first(20)])];
  });
  check('배경음악 — 담당 일의 그림은 일과 곡 그대로, 다른 행위 그림에서 바뀐다', () => {
    const packs = TWO.assets.packs, hot = (id, name) => B.isHot(cfg.bgm, id, Object.values(vn.routeTag(packs.find((p) => p.id === id), name) || {})), pic = PICS[DUO[0].key].scene, work = pic.filter((x) => !hot('azki_scene', `azki.nude.${x}`));
    return [work.length >= 5 && work.length <= 9 && work.includes('hand_milking') && !hot('azki_face', 'azki.nude.smile') && hot('azki_scene', `azki.nude.${pic.find((x) => !work.includes(x))}`), `안 바꾸는 그림 ${work.join(' ')} · 바꾸는 그림 ${pic.length - work.length}`];
  });
  check('배경음악 — 스캇 표현을 꺼도 연료 담당의 그림은 일과 곡 그대로, 다른 행위 그림에서 바뀐다', () => {
    const hot = (name) => B.isHot(cfg.bgm, 'azki_scene_off', Object.values(vn.routeTag(TWO.assets.packs.find((p) => p.id === 'azki_scene_off'), name))), pic = TWO.assets.packs.find((p) => p.id === 'azki_scene_off').slots[2].values, work = pic.filter((x) => !hot(`azki.nude.${x}`));
    return [work.includes('anal_beads') && work.includes('hand_milking') && !work.includes('cowgirl.hard') && work.length === 7, `안 바꾸는 그림 ${work.join(' ')}`];
  });
  check('배경음악 — 곡마다 카드에 넣을 mp3가 있고, 조각으로 읽힌다', () => {
    const names = [...new Set(cfg.bgm.map((r) => r.name))], bad = names.filter((n) => { const f = __P('소리', '배경음악', `${n}.mp3`); return !fs.existsSync(f) || !((B.parse(new Uint8Array(fs.readFileSync(f)))?.n || 0) > 1700); });
    return [names.length === 20 && !bad.length, `${names.length}곡 · 문제 ${bad.join(' ') || '없음'}`];
  });
}

console.log('━━ 📡 라이브 방송 ━━');
{
  const C = SC.require('stream'), vn = SC.require('vn'), go = (Q2, vars = {}, id = 'cast_go') => engine.runInstant(Q2, fresh(Q2, vars), id);
  const chat = (n) => Array.from({ length: n }, (_, i) => ({ who: `동네${i}`, text: `말 ${i}` }));
  const air = (Q2, st, n = 9) => { const s = engine.sendPhase(Q2, st, { rng: seededRng('live', 1) }); return { s, st: engine.outputPhase(Q2, s.state, {}, {}, { rng: seededRng('live', 2), stream: chat(n) }).state }; };
  check('방송 — 켜면 저녁 7시 휴게실에서 라이브로 나오고, 현황 · 채팅이 진행자를 안다', () => {
    const r = go(TWO), a = air(TWO, r.state), lk = (k) => look(TWO, a.st, k), p = String(a.s.promptBlock);
    return [r.done && lk('hour') === 19 && a.st.vars.location === '휴게실' && a.st.stream.live.host === '아즈키' && a.st.stream.chat.length === 9 && /진행 아즈키/.test(p) && /생방송을 켰다/.test(p) && !/[{}]/.test(Object.values(a.st.stream.live).join()), J([lk('hour'), a.st.vars.location, a.st.stream.live])];
  });
  check('방송 — 밤 9시에 켜면 시각을 되돌리지 않는다', () => { const st = fresh(TWO); st.vars[SC.require('time').EPOCH_KEY] += 14 * 60; const a = air(TWO, engine.runInstant(TWO, st, 'cast_go').state); return [look(TWO, a.st, 'hour') === 21, look(TWO, a.st, 'hour')]; });
  check('방송 — 안 깨어난 사람 · 쓰러진 사람 · 탱크에 든 사람은 진행을 못 한다', () => {
    const g = [go(TWO, { cast_who: '카나타' }), go(TWO, { cast_who: '카나타', b_in: true }), go(TWO, { a_down: 2 }), go(TWO, { grow_who: '아즈키', grow_left: 3, grow_mix: '단백' })].map((r) => r.done);
    return [J(g) === J([false, true, false, false]), J(g)];
  });
  check('방송 — 누구와: 고른 사람이 방송 내내 함께 있는 것으로 전해진다. 진행자와 쉬는 사람은 빠진다', () => {
    const co = (v) => look(TWO, fresh(TWO, v), 'cast_co'), pick = (v, x) => SC.require('party').applyPartyPick(TWO, fresh(TWO, v), 'cast_with', x).ok, both = { b_in: true, cast_with: '다 같이' }, a = air(TWO, go(TWO, both).state);
    const got = [co(both), co({ b_in: true, cast_with: '카나타' }), co({ ...both, cast_who: '카나타' }), co({ b_in: true }), co({ b_in: true, cast_with: '아즈키' }), co({ cast_with: '다 같이' }), co({ ...both, b_down: 1 })], can = [pick({ b_in: true }, '카나타'), pick({ b_in: true }, '다 같이'), pick({ b_in: true }, '아즈키'), pick({}, '카나타'), pick({}, '다 같이'), pick({ ...both }, '혼자')];
    return [J(got) === J(['카나타', '카나타', '아즈키', '', '', '', '']) && J(can) === J([true, true, false, false, false, true]) && /함께 나오는 사람: 카나타/.test(String(a.s.promptBlock)) && a.st.stream.live.with === '카나타' && !a.st.stream.live.topic.includes('카나타'), J([got, can, a.st.stream.live])];
  });
  check('방송 — 끝내기 · 하루 마감이면 다음 글은 보통 화면. 마감은 그대로 정산된다', () => {
    const st = air(TWO, go(TWO).state).st, end = air(TWO, engine.runInstant(TWO, st, 'cast_end').state).st, z = turn(TWO, st, { arm: ['sleep'] }).state;
    return [!end.stream.live && !z.vars.cast_on && !z.stream.live && look(TWO, z, 'hour') === 7 && z.vars.location === '숙소', J([end.stream.live, z.vars.cast_on, look(TWO, z, 'hour')])];
  });
  check('방송 — ⏩를 켜도 꺼지고, 켰다 끈 날과 안 켠 날의 정산이 같다(안 봐도 손해가 없다)', () => {
    const KEY = (v) => J(Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith('cast_') && !/_y_cast$|_air$/.test(k)))), day1 = (st) => turn(TWO, st, { arm: ['sleep'] }).state.vars;
    const base = fresh(TWO), n0 = turnNo, a = day1(base); turnNo = n0; const b = day1(engine.runInstant(TWO, base, 'cast_go').state), f = turn(TWO, engine.runInstant(TWO, base, 'cast_go').state, { ff: true }).state;
    return [KEY(a) === KEY(b) && !f.vars.cast_on && !f.stream.live, KEY(a) === KEY(b) ? J(f.vars.cast_on) : Object.keys(a).filter((k) => !k.startsWith('cast_') && !/_y_cast$|_air$/.test(k) && J(a[k]) !== J(b[k])).map((k) => `${k} ${a[k]}→${b[k]}`).join(' · ')];
  });
  check('방송 — 매니저 채팅만 된다. 후원 칸은 없다', () => { const st = air(TWO, go(TWO).state).st, r = engine.castSend(TWO, st, { name: '사칭', body: '질문은 하나씩' }); return [r.ok && r.state.stream.chat.at(-1).w === '매니저' && !engine.castSend(TWO, st, { body: 'x', amount: 100 }).ok && C.panelView(TWO, st).give === null, J(r.state.stream.chat.at(-1))]; });
  // 후원 · 목표 (v1.62.0)
  const LV2 = require('./live'), paid = (Q2, st, a) => { const t = JSON.parse(J(st)); t.stream.next = a; const s = engine.sendPhase(Q2, t, { rng: seededRng('live', 1) }); return { s, st: engine.outputPhase(Q2, s.state, {}, {}, { rng: seededRng('live', 2), stream: [...chat(4), { who: '농부', text: '힘내', gift: true }] }).state }; };
  check('방송 후원 — 그 자리에서는 모이기만 하고, 그날 밤 장부의 그 밖으로 들어온다', () => {
    const on = air(TWO, go(TWO).state).st, g = paid(TWO, on, 25).st, n0 = turnNo, a = turn(TWO, on, { arm: ['sleep'] }).state; turnNo = n0; const b = turn(TWO, g, { arm: ['sleep'] }), v = b.state.vars, p = String(engine.sendPhase(TWO, b.state, { rng: seededRng('live', 3) }).promptBlock);
    return [g.vars.cast_tip === 25 && g.vars.cast_cnt === 1 && g.vars.credits === on.vars.credits && v.credits - a.vars.credits === 25 && v.wk_etc - a.vars.wk_etc === 25 && v.cast_got === 25 && !v.cast_tip && !v.cast_cnt && /방송 후원 25cr이 들어왔다/.test(p), J([g.vars.cast_tip, v.credits - a.vars.credits, v.wk_etc - a.vars.wk_etc, v.cast_got])];
  });
  check('방송 후원 — 하루 다섯 번까지. 방송 한 번(네 응답)에 15~35cr, 온종일 틀어도 평균 70cr 아래', () => {
    const play = (n, seed) => { let k = seed; const r = () => { k = (k * 16807) % 2147483647; return k / 2147483647; }; let st = go(TWO).state, big = 0; for (let i = 0; i < n; i++) { st = engine.outputPhase(TWO, engine.sendPhase(TWO, st, { rng: r }).state, {}, {}, { rng: r, stream: chat(1) }).state; if (st.stream.show.gifts.some((x) => x.k === 'x')) big = 1; } return [st.vars.cast_tip, st.vars.cast_cnt, big]; };
    const four = Array.from({ length: 160 }, (_, i) => play(4, 7919 * (i + 1))), long = Array.from({ length: 24 }, (_, i) => play(20, 104729 * (i + 1))), avg = (l, i) => l.reduce((t, x) => t + x[i], 0) / l.length;
    return [avg(four, 0) > 15 && avg(four, 0) < 35 && avg(long, 0) < 75 && long.every((x) => x[1] <= LV2.A_DAY) && avg(four, 2) > 0.08 && avg(four, 2) < 0.3, `한 번 ${avg(four, 0).toFixed(1)}cr(대박 ${Math.round(avg(four, 2) * 100)}%) · 온종일 ${avg(long, 0).toFixed(1)}cr`];
  });
  check('방송 목표 — 채우면 물건이 휴게실에 들어오고 식구들 기분이 오르고, 다음 목표로 넘어간다. 여덟 가지 뒤에는 케이크', () => {
    const on = air(TWO, go(TWO, { cast_fund: 38, a_mood: 60, b_mood: 60 }).state).st, g = paid(TWO, on, 5).st, l = g.stream.live.goal, last = fresh(TWO, { cast_goal: 8, cast_fund: 119 });
    return [l.label === '전기담요' && l.hit === 1 && l.have === 43 && l.need === 40 && g.vars.cast_goal === 1 && g.vars.cast_fund === 3 && g.vars.a_mood === 66 && g.vars.b_mood === 60 && look(TWO, g, 'cast_items') === '전기담요' && look(TWO, g, 'cast_want') === LV2.GOALS[1][0] && look(TWO, last, 'cast_want') === LV2.CAKE[0] && look(TWO, last, 'cast_items').split(' · ').length === 8, J([l, g.vars.cast_goal, g.vars.cast_fund, g.vars.a_mood, look(TWO, last, 'cast_items')])];
  });
  check('방송 종류 — 노래 · 게임은 저녁 휴게실, ASMR은 밤 10시 · 18금은 밤 11시 숙소에서. 자정을 넘겼으면 그 자리에서', () => {
    const at = (show, v = {}) => { const a = air(TWO, go(TWO, { cast_show: show, a_mood: 70, ...v }).state); return [look(TWO, a.st, 'hour'), a.st.vars.location, a.st.stream.live?.topic, a.st.stream.live?.viewers]; }, got = Object.keys(LV2.SHOWS).map((k) => at(k));
    const late = fresh(TWO, { cast_show: '18금', a_mood: 70 }); late.vars[SC.require('time').EPOCH_KEY] += 18 * 60; const dawn = air(TWO, engine.runInstant(TWO, late, 'cast_go').state);
    return [got.length === 8 && got.slice(0, 6).every((x) => x[0] === 19 && x[1] === '휴게실') && J(got[6].slice(0, 3)) === J([22, '숙소', 'ASMR']) && J(got[7].slice(0, 3)) === J([23, '숙소', '18금']) && got[7][3] > got[0][3] && look(TWO, dawn.st, 'hour') === 1, J([got, look(TWO, dawn.st, 'hour')])];
  });
  check('방송 종류 — 18금은 나오는 사람이 모두 내켜야(기분 50) 한다. 고르는 칸도 잠긴다. 다른 방송은 상관없다', () => {
    const run = (v) => go(TWO, { cast_show: '18금', ...v }).done, pick = (v) => SC.require('party').applyPartyPick(TWO, fresh(TWO, v), 'cast_show', '18금').ok, both = { b_in: true, cast_with: '다 같이' };
    const got = [run({ a_mood: 49 }), run({ a_mood: 50 }), run({ a_mood: 80, ...both, b_mood: 40 }), run({ a_mood: 80, b_in: true, b_mood: 40 }), run({ a_mood: 80, ...both, b_mood: 60 }), pick({ a_mood: 40 }), pick({ a_mood: 60 }), pick({ a_mood: 80, ...both, b_mood: 40 }), go(TWO, { a_mood: 10, cast_show: '노래' }).done];
    return [J(got) === J([false, true, false, true, true, false, true, false, true]), J(got)];
  });
  // ── 구독자 · 홍보 담당 · 자유 방송 (rev 47) ──
  {
    const keep = turnNo, K = T.cast, sun7 = (sch, v) => withVars(nights(quiet(sch), fresh(quiet(sch)), 6), { ...MILD, ...v }), Q2 = quiet(TWO), [A, B2] = DUO, FULL = { feed: 90, power: 100, owed: 0, a_cond: 90, b_cond: 90, a_sat: 90, b_sat: 90, interest_paid: true }, at = (v = {}) => fresh(Q2, { ...FULL, ...v }), sleep = (s, sch = Q2) => turn(sch, s, { arm: ['sleep'] }).state, same = (f) => { const n = turnNo, r = f(); turnNo = n; return r; };
    check('홍보 담당 — 기분 구간대로 구독자가 늘고 컨디션이 6 준다. 창고 · 숙련도 · 상급에는 안 걸리고, 쉬는 날에는 안 는다', () => {
      const run = (mood, v = {}) => { const s = sleep(at({ a_job: '홍보', a_mood: mood, a_rest: '0일', weather: '흐림', temp: 20, ...v })).vars; return [s.subs, s.a_got, s.a_cond - 90, s.a_res, s.milk, s.fame]; }, g = [90, 70, 50, 20].map((m) => run(m)), off = sleep(at({ a_job: '홍보', a_down: 2 })).vars, sk = sleep(at({ a_job: '홍보', a_rest: '0일' })).vars;
      return [J(g.map((x) => x[0])) === J(K.gain.map((x) => x[1])) && g.every((x) => x[1] === x[0] && x[2] === -K.tired && x[3] === '—' && x[4] === 0) && J(g.map((x) => x[5])) === '[1,0,0,0]' && off.subs === 0 && Object.values(GOODS).every((x) => sk[`a_sk_${x.v}`] === 0), J([g, off.subs])];
    });
    check('홍보 담당 — 같이 일한 날은 넷 더, 방송한 날이 쌓이면 단골 팬이 붙는다. 해가 바뀌어도 남는다', () => {
      const run = (v) => sleep(at({ a_job: '홍보', a_mood: 70, a_rest: '0일', ...v })).vars.subs, base = run({}), fans = [9, 10, 30, 60].map((n) => run({ a_air: n }) - base), ny = at({ a_air: 41, a_y_cast: 41 }); ny.vars.time_epoch += 274 * 1440; const z = sleep(ny).vars;
      return [run({ pair_day: A.name }) - base === T.together.subs && J(fans) === J([0, ...[...K.fans].reverse().slice(1).map((x) => x[1])]) && z.a_air === 41 && z.a_y_cast === 0, J([fans, z.a_air, z.a_y_cast])];
    });
    check('구독자 — 일요일 밤마다 5% 떠난다. 켜서 보든 빨리 가든 홍보 담당이 모은 만큼은 같다', () => {
      const sun = sun7(TWO, { ...FULL, subs: 400 }), z = sleep(sun).vars.subs, s0 = at({ a_job: '홍보', a_mood: 70, a_rest: '0일', subs: 100, feed: 200 }), walk = same(() => { let s = s0; for (let i = 0; i < 6; i++) s = sleep(s); return s; }), ff = same(() => turn(Q2, s0, { ff: true }).state);
      return [z === 380 && look(Q2, walk, 'weekday') === '일' && look(Q2, ff, 'weekday') === '일' && walk.vars.subs > 200 && Math.abs(walk.vars.subs - ff.vars.subs) <= 24, J([z, walk.vars.subs, ff.vars.subs])];
    });
    check('구독자 — 많을수록 파는 값에 덤: 출하 · 나눠 낸 납품 · 가공품. 주문 보너스에는 안 붙고 정산서에 제 줄이 있다', () => {
      const s = (v) => sun7(TWO, { ...FULL, milk: 50, milk_val: 400, market: '평소 값', order_good: '우유', order_left: 0, credits: 1000, wk_promo: 0, ...v }), sell = (id, v) => { const st = s(v), r = engine.runInstant(TWO, st, id); return [r.state.vars.credits - 1000, r.state.vars.wk_promo, r.state.vars.wk_sell - st.vars.wk_sell]; };
      const g = K.up.map(([lo, up]) => { const [c, p] = sell('sell_milk', { subs: lo }); return c === 400 + 4 * up && p === 4 * up; }), below = sell('sell_milk', { subs: K.up.at(-2)[0] - 1 }), craft = sell('sell_craft', { subs: 400, craft_val: 300, cheese: 10, upg_craft: 1 });
      const order = sell('deliver', { subs: 400, order_left: 45, order_weeks: 1 }), bonus = look(TWO, s({ order_left: 45 }), 'order_bonus'), book = screen(TWO, engine.runInstant(TWO, s({ subs: 400 }), 'sell_milk').state, 'ledger');
      return [g.every(Boolean) && J(below) === '[400,0,400]' && J(craft.slice(0, 2)) === '[330,30]' && order[0] === 360 + 36 + bonus && order[1] === 36 && /방송 덤/.test(book), J([g, below, craft, order, bonus])];
    });
    check('구독자 — 켜서 본 방송은 반응 1점마다 셋, 하루 아홉까지. 방송 중일 때만 보조가 매긴다', () => {
      const on = go(TWO, FULL).state, fun = (st, ns) => ns.reduce((s, n) => turn(Q2, s, { changes: { cast_fun: n } }).state, st), got = [[], [1], [2], [2, 2, 2]].map((l) => sleep(fun(on, l)).vars), dark = turn(Q2, at(), { changes: { cast_fun: 2 } }).state.vars.cast_fun;
      const ask = (s) => /오늘 방송 반응/.test(engine.buildAuxPrompt(TWO, engine.sendPhase(TWO, s, { rng: seededRng('live', 1) }).state, '장면', '', ''));
      return [J(got.map((v) => v.subs)) === J([0, 3, 6, 9]) && got.every((v) => v.cast_fun === 0) && dark === 0 && ask(on) && !ask(at()), J([got.map((v) => v.subs), dark, ask(on), ask(at())])];
    });
    check('자유 방송 — 한 해를 살면 한 주에 하루, 월~토에 고루. 기분 60이 넘고 일할 수 있는 사람만, 홍보 담당은 빠진다', () => {
      const seen = [], bad = []; let s = at({ b_in: true, feed: 900 });
      for (let i = 0; i < 200; i++) { s = withVars(sleep(s), { feed: 900, a_cond: 90, b_cond: 90, a_mood: 70, b_mood: i % 40 < 20 ? 70 : 40, a_job: i % 80 < 40 ? '우유' : '홍보', owed: 0 }); const w = s.vars.free_who; if (w) { seen.push([look(TWO, s, 'elapsed'), look(TWO, s, 'dow'), w, look(TWO, s, 'free_show')]); } }
      // 뽑은 것은 간밤의 값이라, 값을 바꾼 이튿날은 견주지 않고 규칙은 아래에서 따로 본다
      const pickOf = (v) => { const l = new Set(); for (let i = 0; i < 24; i++) l.add(sleep(at({ b_in: true, free_dow: 2, a_mood: 80, b_mood: 80, ...v })).vars.free_who); return [...l].sort().join(','); }, both = [A.name, B2.name].sort().join(',');
      const g = [pickOf({}), pickOf({ b_mood: 40 }), pickOf({ a_job: '홍보' }), pickOf({ b_down: 3 }), pickOf({ b_in: false }), pickOf({ free_dow: 3 }), pickOf({ a_mood: 40, b_mood: 40 })], days = new Set(seen.map((x) => x[1])), wk = seen.map((x) => Math.floor((x[0] - 1) / 7));
      return [seen.length >= 14 && new Set(wk).size === wk.length && !days.has(0) && days.size >= 5 && new Set(seen.map((x) => x[3])).size >= 3 && J(g) === J([both, A.name, B2.name, A.name, A.name, '', '']), J([seen.length, [...days].sort(), g])];
    });
    check('자유 방송 — 아침에 그 사람이 톡을 보내고 할 일에 뜬다. 안 봐도 구독자와 그 사람 기분이 2씩, 이튿날이면 끝', () => {
      const s0 = at({ b_in: true, free_who: B2.name, free_no: 2, b_mood: 60 }), z = turn(TWO, s0).state, talk = z.msgr.rooms.find((r) => r.key === 'b').msgs.map((m) => m.body).join(), home = screen(TWO, s0), a = same(() => sleep(s0)).vars, b = same(() => sleep(withVars(s0, { free_who: '' }))).vars;
      return [talk.includes(B2.air.say[1]) && home.includes(`📡 오늘 ${iga2(B2.name)} 스스로 방송을 켠다 — ${B2.air.shows[1]}`) && a.subs - b.subs === K.free.subs && a.b_mood - b.b_mood === K.free.mood && a.a_mood === b.a_mood && a.free_who === '' && a.b_air === 1, J([talk.slice(-60), a.subs, a.b_mood - b.b_mood])];
    });
    check('자유 방송 — 단추를 누르면 그 사람의 그 방송이 켜지고, 보고 나면 단추가 사라진다. 홍보 담당을 두면 현황에 적힌다', () => {
      const s0 = at({ b_in: true, free_who: B2.name, free_no: 1, cast_show: '18금', cast_with: '다 같이' }), r = engine.runInstant(TWO, s0, 'cast_free'), a = air(TWO, r.state), p = String(a.s.promptBlock), l = a.st.stream.live, off = engine.runInstant(TWO, a.st, 'cast_end').state, duty = String(engine.sendPhase(TWO, at({ a_job: '홍보', subs: 55 }), { rng: seededRng('live', 1) }).promptBlock);
      return [r.done && l.host === B2.name && l.topic === B2.air.shows[0] && !l.with && p.includes(`오늘은 ${iga2(B2.name)} 제가 하고 싶어서`) && !canDo(TWO, off, 'cast_free') && !canDo(TWO, at(), 'cast_free') && /정제소 방송: 구독자 55명 · 홍보 담당 아즈키/.test(duty) && !/\{(cast|free|promo|subs)/.test(p + duty), J([l, duty.match(/정제소 방송:.*/)?.[0]])];
    });
    check('자유 방송 — 사람마다 하고 싶은 것 둘과 톡 둘. 심야 방송은 없고, 시각이 맞고, 서로 다르다', () => {
      const bad = PEOPLE.flatMap((p) => { const a = p.air; if (!a) return [`${p.name}: 없음`]; return a.shows.flatMap((x, i) => [(!LV2.SHOWS[x] || x === '18금') && '모르는 방송', !(a.say[i] || '').includes(LV2.SHOWS[x]?.at ? '밤 10시' : '저녁 7시') && '시각', ((a.say[i] || '').length < 30 || a.say[i].length > 110) && '길이', /[{}]/.test(a.say[i]) && '중괄호'].filter(Boolean).map((w) => `${p.name} ${x}: ${w}`)).concat(new Set(a.shows).size !== 2 ? [`${p.name}: 같은 방송`] : []); }), all = PEOPLE.flatMap((p) => p.air?.say || []);
      return [!bad.length && new Set(all).size === PEOPLE.length * 2 && new Set(PEOPLE.flatMap((p) => p.air.shows)).size >= 6, J(bad)];
    });
    check('방송 앱 · 주간 배정 · 장터 — 구독자와 덤이 보이고, 빈자리나 깨진 글이 없다. 방송 중에는 판을 접는다', () => {
      const v = { ...FULL, b_in: true, a_job: '홍보', a_air: 12, a_mood: 70, subs: 250, cast_new: 24 }, app = screen(TWO, at(v), 'cast'), none = screen(TWO, at(), 'cast'), shop = screen(TWO, sun7(TWO, { ...v, milk: 50, milk_val: 400, market: '평소 값' }), 'shop'), crew = SC.require('schedule'), info = S.schedule.crew[0].info, say = engine.renderTemplate(info, engine.makeLookup(TWO, at(v).vars));
      const raw = (st) => SC.require('render').renderPanelTemplate(TWO, st, TWO.party.tabs.find((t) => t.id === 'cast').template);
      return [app.includes('250명') && app.includes('파는 값에 +6%') && app.includes('400명이면 +10%') && app.includes('어제 +24명') && app.includes(`${A.name} — 일하는 날 +26명(단골 팬 +2)`) && none.includes('0명') && none.includes('홍보로 두면') && shop.includes('방송 덤 +24cr') && say.includes('일하는 날 구독자 +26') && !say.includes('숙련도') && /cs-hide/.test(raw(at({ ...v, cast_on: true }))) && !/cs-hide/.test(raw(at(v))) && !/undefined|NaN|[{}]/.test(app + none + shop + say), app.slice(0, 700) + ' / ' + say];
    });
    check('구독자 알림 — 덤이 새로 오를 때만 한 통. 줄었다 다시 올라도 안 온다', () => {
      const n = (s) => s.msgr.rooms.find((r) => r.key === 'coop').msgs.filter((m) => /방송 구독자/.test(m.title || '')).length; let s = turn(TWO, at({ subs: 78 })).state; const l = [n(s)];
      for (const x of [85, 90, 60, 85, 210]) { s = withVars(s, { ...FULL, subs: x }); s = turn(TWO, s, { arm: ['sleep'] }).state; l.push(n(s)); }
      return [J(l) === '[0,1,1,1,1,2]', J(l)];
    });
    turnNo = keep;
  }
  check('방송 종류 — 켜는 장면과 채팅 분위기가 종류를 따른다. 옛 넷은 덧붙는 말이 없다', () => {
    const see = (show) => { const s = engine.sendPhase(TWO, go(TWO, { cast_show: show, a_mood: 70 }).state, { rng: seededRng('live', 1) }); return [String(s.promptBlock), engine.buildAuxPrompt(TWO, s.state, '장면', '', '')]; }, sing = see('노래'), night = see('18금'), talk = see('수다');
    return [/낡은 마이크/.test(sing[0]) && /노래 방송이다/.test(sing[1]) && /싫다고 한 것은 하지 않는다/.test(night[0]) && /성인 인증을 마친 어른들만/.test(night[1]) && !/방송이다/.test(talk[1].split('[생방송 채팅]')[1].replace(/생방송으로/g, '')) && ![...sing, ...night, ...talk].some((x) => /\{\(?cast_|cast_show/.test(x)), ''];
  });
  // ═══ 📰 주간 밀브룩 — paper.js ═══
  const PP = require('./paper'), GZ = SC.require('gazette'), WRITE = { lead: { title: '1면', body: '글이다.', photo: '정제소' } }, last = (st) => st.gazette.issues.at(-1), HOME = arrive(TWO, { begun: true, debt0: T.start.debt });
  const sleep = (st, g = WRITE) => { const s = engine.sendPhase(TWO, engine.toggleAction(TWO, st, 'sleep').state, { rng: seededRng('paper', st.meta.turn) }), aux = engine.buildAuxPrompt(TWO, s.state, '장면', '', ''); const o = engine.outputPhase(TWO, s.state, {}, {}, { rng: seededRng('paper', 7), gazette: g }).state; delete o.meta.pendingChoice; return { p: String(s.promptBlock), aux, st: o }; };
  const weeks = (st, n) => { let x = st; for (let i = 0; i < n * 7; i++) x = sleep(x).st; return x; };
  check('신문 — 인수한 일요일에는 없고, 이튿날 월요일 아침에 1호가 온다. 표 셋과 사진 후보', () => {
    const a = engine.outputPhase(TWO, engine.sendPhase(TWO, HOME, { rng: seededRng('paper', 1) }).state, {}, {}, { rng: seededRng('paper', 2) }).state, b = sleep(a), i = last(b.st);
    return [!a.gazette.issues.length && i.no === 1 && i.date === '2187년 4월 2일 월요일' && i.boards.length === 3 && i.boards[0].r.length === 5 && i.boards[1].r.length === 7 && i.boards[1].s === 1 && i.photo?.i === 'bg.dock.day.clear' && b.aux.includes(GZ.HEADING) && b.aux.includes('언덕 전망대') && !b.aux.split(GZ.HEADING)[1].includes('놀이공원') && !/\{[a-z(]/.test(J(i.boards)) && !b.aux.split(GZ.HEADING)[1].includes('{('), J(i.boards)];
  });
  check('신문 — 신문이 알 리 없는 것은 안 간다(소지금 · 빚 · 기분 · 컨디션)', () => { const t = sleep({ ...HOME, vars: { ...HOME.vars, credits: 77123, a_mood: 33 } }).aux.split(GZ.HEADING)[1]; return [!/77,?123|빚|기분|컨디션|친밀도|아즈키/.test(t), (t.match(/77,?123|빚|기분|컨디션|친밀도|아즈키/) || [''])[0]]; });
  check('신문 — 네 주는 그냥 오고, 구독을 안 하면 거기서 멈춘다. 그동안 돈은 안 든다', () => {
    const x = weeks(HOME, 6), free = weeks({ ...HOME, vars: { ...HOME.vars, paper_on: false, paper_free: 0 } }, 6);
    return [last(x).no === PP.FREE && x.gazette.issues.length === PP.FREE && !x.vars.paper_on && x.vars.credits === free.vars.credits && !free.gazette.issues.length, J([x.gazette.issues.map((i) => i.no), x.vars.credits, free.vars.credits])];
  });
  check('신문 — 구독하면 이어진다. 한 주 값은 일요일 밤에 한 번, 장부의 그 밖으로. 주중에 구독하면 이번 주 것이 바로 온다', () => {
    const six = weeks({ ...HOME, vars: { ...HOME.vars, free_weeks: 9 } }, 6), wed = sleep(sleep(six).st).st, r = engine.runInstant(TWO, wed, 'paper_join'), j = r.state; engine.earn(TWO, j, 'panel');
    const on = weeks(j, 1), off = weeks(wed, 1), quit = engine.runInstant(TWO, on, 'paper_quit').state, z = weeks(quit, 1), poor = engine.runInstant(TWO, { ...wed, vars: { ...wed.vars, credits: 2 } }, 'paper_join').done;
    return [r.done && wed.vars.credits - j.vars.credits === PP.FEE && last(j).no === 7 && last(on).no === 8 && off.vars.credits - on.vars.credits === PP.FEE * 2 && off.vars.wk_etc - on.vars.wk_etc + off.vars.lw_etc - on.vars.lw_etc === PP.FEE * 2 && last(z).no === 8 && !z.vars.paper_on && !poor, J([last(j).no, last(on).no, off.vars.credits - on.vars.credits, last(z).no, poor])];
  });
  check('신문 — 그 주에 있었던 일이 사실로 실린다: 방송 · 축제 · 깨어난 식구 · 새로 연 곳. 없었으면 안 실린다', () => {
    const sun = weeks(HOME, 2), v = { ...sun.vars, cast_wk: 2, cast_mem: '아즈키의 노래 방송', paper_fest: '파종제', paper_new: '카나타', town_life: 2, town_life_old: 1, lw_order: 0 }, a = sleep({ ...sun, vars: v }), t = a.aux.split(GZ.HEADING)[1], b = sleep(sun).aux.split(GZ.HEADING)[1], nx = sleep(a.st).st;
    return [t.includes('저녁 방송을 2번 내보냈다. 마지막은 아즈키의 노래 방송') && t.includes('지난 토요일의 축제: 파종제') && t.includes('새 식구가 깨어났다: 카나타') && t.includes('새로 문을 연 곳: ') && !/내보냈다|지난 토요일의 축제|깨어났다|문을 연 곳/.test(b) && nx.vars.paper_fest === '' && nx.vars.paper_new === '' && nx.vars.cast_lw === 2, t.slice(0, 900)];
  });
  check('신문 — 정제소의 큰일 넷(rev 60): 등급이 오른 주 · 완납 증명서를 받은 주 · 반지를 나눈 주 · 송년회의 주에만 실리고 그다음 주에는 빠진다. 하던 판에 처음 덮은 주는 조용하다', () => {
    const sun = weeks(HOME, 2), cut = (x) => x.aux.split(GZ.HEADING)[1], RE = /불린다|완납 증명서|반지를 나눈|한 해의 상/;
    const a = sleep({ ...sun, vars: { ...sun.vars, fame: T.fame.at[1], debt: 0, paper_vow_wk: '아즈키', paper_ye_wk: '🥇 1등상 — 아즈키(우유 100병)' } }), ta = cut(a);
    let x = a.st; for (let i = 0; i < 6; i++) x = sleep(x).st; const b = sleep(x), calm = cut(sleep(sun));
    const old = sleep({ ...sun, vars: { ...sun.vars, fame: T.fame.at[2] + 5, debt: 0, rank_seen: -1, debt_seen: -1 } });
    const { evaluate } = SC.require('expr'), ev = (e, vars) => evaluate(e.expr, engine.makeLookup(TWO, { ...HOME.vars, ...vars }), null);
    const vg = TWO.actions.find((q) => q.id === 'vow_go').effects, vi = vg.findIndex((e) => e.set === 'paper_vow_wk'), ye = [TWO.rules.events.find((e) => e.id === 'yearend'), ...TWO.actions.find((q) => q.id === 'sleep').detours].filter((d) => d.effects.some((e) => e.set === 'ye_day')).map((d) => d.effects.findIndex((e) => e.set === 'paper_ye_wk'));
    return [sun.vars.rank_seen === 0 && sun.vars.debt_seen === 0 && ta.includes(`「${T.fame.names[1]}」`) && ta.includes('완납 증명서') && ta.includes('반지를 나눈 식구: 아즈키') && ta.includes('한 해의 상을 나눴다: 🥇') && !/빚|소지금/.test(ta) && !RE.test(calm) && !RE.test(cut(b)) && b.st.vars.paper_rank === '' && b.st.vars.paper_debt === false && b.st.vars.paper_vow === '' && b.st.vars.paper_ye === '' && a.st.vars.paper_vow_wk === ''
      && !RE.test(cut(old)) && old.st.vars.rank_seen === 2 && old.st.vars.debt_seen === 1
      && vi >= 0 && vi < vg.findIndex((e) => e.set === 'vow_who') && ev(vg[vi], { vow_who: '아즈키' }) === '아즈키' && ev(vg[vi], { vow_who: '아즈키', paper_vow_wk: '카나타' }) === '카나타 · 아즈키' && ye.length === 2 && ye.every((i) => i >= 0), J([ta.match(RE) && ta.split('\n').filter((l) => RE.test(l)), old.st.vars.rank_seen, old.st.vars.debt_seen, vi, ye])];
  });
  check('신문 — 토요일 축제에 갔으면 그렇게 적힌다. 사진 후보의 그림이 모두 카드에 있다', () => {
    const N = new Set(J(NAMES).match(/"bg\.[^"]+"/g).map((x) => x.slice(1, -1))), lack = S.gazette.photos.filter((p) => !N.has(p.img)).map((p) => p.img), per = (stage) => { const st = fresh(S, { town_nature: stage, town_leisure: stage, town_life: stage, town_industry: stage }), lk = engine.makeLookup(S, st.vars), on = S.gazette.photos.filter((p) => !p.when || SC.require('expr').evaluate(p.when, lk, null)).map((p) => p.name); return [on.length, new Set(on).size]; };
    let st = HOME; for (let i = 0; i < 20; i++) st = sleep(st).st; const day = look(TWO, st, 'day_id'); st = { ...st, vars: { ...st.vars, fest: true } }; const n = sleep(st).st;
    return [!lack.length && [0, 2, 5].map(per).every(([a, b]) => a === b) && day === 'seed' && n.vars.paper_fest === '파종제 · 정제소 식구도 다 같이 나왔다', J([lack, [0, 2, 5].map(per), day, n.vars.paper_fest])];
  });
  // ═══ 🧾 결과 종이 — papers.js ═══
  const PM = SC.require('papers'), copy = (x) => JSON.parse(J(x));
  const SUNDAY = (() => { const s = engine.reconcileState(S, JSON.parse(fs.readFileSync(__P('점검세이브/1-일요일-장터.json'), 'utf8')).current); return (v) => { const x = copy(s); Object.assign(x.vars, v); return x; }; })();
  const sunday = (v, id) => { const r = engine.runInstant(S, SUNDAY(v), id); return { done: r.done, why: r.blocked, st: r.state, w: r.state.papers.wait, fails: (r.state.meta.exprFails || []).filter((x) => x.includes('결과 종이')) }; };
  check('결과 종이 — 일요일에 이자와 공과금을 내면 영수증. 줄을 다 더하면 순수익이고, 도장은 벌이를 본다', () => {
    const n = (t) => Number(t.replace(/[+,cr]/g, '').replace('−', '-')), go = (v) => sunday({ wk_sell: 1240, wk_order: 250, credits: 3000, ...v }, 'pay_interest'), a = go({ net_best: 0 }), b = go({ net_best: 500 }), c = go({ wk_sell: 10, wk_order: 0, wk_feed: 400 }), d = a.w[0], rows = d.rows.filter((r) => r && r[0] !== '남은 빚');
    return [a.done && a.w.length === 1 && d.look === 'receipt' && rows.reduce((s, r) => s + n(r[1]), 0) === n(d.total[1]) && n(d.total[1]) === look(S, a.st, 'wk_net') && d.stamp[0] === '흑자' && !d.badge && b.w[0].stamp[0] === '대흑자' && b.w[0].badge === '지금까지 최고' && c.w[0].stamp[1] === 1 && c.w[0].total[1].startsWith('−') && ![a, b, c].some((x) => x.fails.length), J([d, b.w[0].stamp, c.w[0].total])];
  });
  check('결과 종이 — 주문은 나눠 실으면 쪽지, 다 채우면 상자. 보너스는 채우기 전 등급의 것이고, 다 팔아서 채워도 나온다', () => {
    const o = { order_good: '우유', order_left: 40, milk: 23, milk_val: 300 }, a = sunday(o, 'deliver'), full = { ...o, milk: 60, milk_val: 700, fame: 95 }, b = sunday(full, 'deliver'), c = sunday(full, 'sell_milk'), other = sunday({ ...full, honey: 5, honey_val: 90 }, 'sell_honey'), bonus = look(S, SUNDAY(full), 'order_bonus'), box = b.w[0], money = (r) => Number(r[1].replace(/[^\d]/g, ''));
    return [a.w[0].look === 'memo' && a.w[0].gauge[0] === a.w[0].gauge[1] - 17 && box.look === 'box' && box.badge === '정제소 등급 ▸ 조합 인증' && box.rows[1][1] === '+' + bonus + 'cr' && money(box.rows[0]) + bonus === b.st.vars.credits - SUNDAY(full).vars.credits && c.w[0].look === 'box' && !other.w.length && ![a, b, c].some((x) => x.fails.length), J([a.w[0], box, c.w[0].rows, other.w.length])];
  });
  check('결과 종이 — 빚을 다 갚는 마지막 한 번에만 증명서. 사진은 같이 사는 사람만, 친한 순서로, 그 그림이 카드에 있다', () => {
    const not = sunday({ debt: 900, credits: 9000, free_weeks: 0, elapsed: 90 }, 'pay_principal'), all = new Set([...READY.flatMap((p) => NAMES.people[p.key].face), ...BG_NAMES]), late = (v) => { const x = engine.reconcileState(S, JSON.parse(fs.readFileSync(__P('점검세이브/3-다-지은-마을.json'), 'utf8')).current); Object.assign(x.vars, { debt: 380, credits: 9000, ...v }); const r = engine.runInstant(S, x, 'pay_principal'); return { ...r, w: r.state.papers.wait }; };
    const one = late({}), many = late({ ...Object.fromEntries(READY.map((p, i) => [p.id + '_in', true])), ...Object.fromEntries(READY.map((p, i) => [p.id + '_int', i])) }), who = (r) => r.w[0].photo.people.map((x) => x[0].split('.')[0]), cfg = PM.paperConfig(S).items.find((x) => x.id === 'debt_free');
    return [!not.w.length && one.w[0].look === 'cert' && who(one).length === READY.filter((p) => one.state.vars[p.id + '_in']).length && J(who(many)) === J([...READY].reverse().slice(0, 4).map((p) => p.key)) && cfg.photo.people.length === READY.length && [cfg.photo.bg, ...cfg.photo.people.map((p) => p.img)].every((x) => all.has(x)), J([not.w.length, who(one), who(many), [cfg.photo.bg, ...cfg.photo.people.map((p) => p.img)].filter((x) => !all.has(x))])];
  });
  check('결과 종이 — 하루 마감 · 구매에는 안 나온다. 가장 많이 번 주는 일요일 밤에 적힌다', () => {
    const s = turn(Q0(), SUNDAY({ wk_sell: 5000, credits: 6000, interest_paid: true, owed: 0 }), { arm: ['sleep'] }).state, on = new Set(S.papers.items.flatMap((x) => x.after));
    return [!s.papers.now.length && s.vars.net_best > 4000 && s.vars.wk_sell === 0 && S.papers.items.filter((x) => (x.after || []).includes('sleep')).map((x) => x.id).join() === 'duel,date_photo,voyage_photo' && ![...on].some((x) => /^(buy|give|grow|tune)/.test(x)), J([s.papers.now, s.vars.net_best, [...on]])];
  });
  // ═══ 🏅 업적 — feats.js ═══ 그 업적을 이루는 상태. 새 업적은 여기에도 한 줄
  const ALL_IN = Object.fromEntries(PEOPLE.map((p) => [`${p.id}_in`, true])), UPG = Object.fromEntries(S.vars.filter((v) => /^upg_/.test(v.id)).map((v) => [v.id, v.max])), A0 = PEOPLE[0].id;
  const FT = require('./feats'), DAY0 = engine.initState(S).vars.time_epoch;   // 4월 1일
  const FEAT_PROBE = {
    first_sale: { wk_sell: 40 }, first_order: { order_good: '우유', order_left: 0, fame: 10 }, best_grade: { [`${A0}_res`]: '특급' }, full_store: { milk: 80 }, big_week: { wk_sell: 3000 }, rank_union: { fame: 100 }, rank_core: { fame: 400 }, one_max: { upg_boiler: 2 }, candle: { cakes: 1 }, all_max: UPG, first_craft: { craft_n: 1 }, all_craft: Object.fromEntries(require('./craft').MADE.map((m) => [`${m.v}_ok`, true])), half_debt: { debt: 15000 }, debt_free: { debt: 0 }, planet_first: { sh_ring: 40 }, planet_five: Object.fromEntries(require('./planet').REGIONS.map((r) => [r.sh, 40])), planet_core: { sh_core: 120 }, voyage_first: { voyages: 1 }, voyage_five: Object.fromEntries(require('./voyage').PLACES.map((p) => [p.n, 1])), fest_first: { vp_linea: '2188년' }, fest_five: Object.fromEntries(require('./voyage').PLACES.map((p) => [p.vp, '2188년'])), sign_first: { vg_linea: 1 }, sign_five: Object.fromEntries(require('./voyage').PLACES.map((p) => [p.vg, 1])),
    first_date: { dates: 1 }, knock: { knocks: 1 }, helper: { pairs: 1 }, peace: { peaces: 1 }, taster: { cookoffs: 1 }, umpire: { duels: 3 }, promise: { pledges: 1 }, two: { b_in: true }, four: { b_in: true, c_in: true, d_in: true }, everyone: ALL_IN, first_tie: { [`${A0}_bond`]: 1 }, close_one: { [`${A0}_bond`]: 2 }, true_tie: { [`${A0}_bond`]: 4 }, vowed: { [`${A0}_vow`]: true }, two_rings: { a_vow: true, b_vow: true }, yearend: { ye_n: 1 }, close_all: { ...ALL_IN, ...Object.fromEntries(PEOPLE.map((p) => [`${p.id}_bond`, 2])) }, five_s: Object.fromEntries(['milk', 'honey', 'liquor', 'water', 'fuel'].map((g) => [`${A0}_sk_${g}`, 140])), snacks: { [`${A0}_treat`]: 1 }, calm: { calm_days: 28 },
    first_spade: { town_life: 1 }, festival: { fest: true }, first_snow: { snow_seen: 1 }, dry_quilt: { wx_ready: true, wx_told: 2 }, open_day: { open_trips: 1 }, neighbor: { town_n: 12 }, ratter: { cat: true }, all_trips: Object.fromEntries(S.vars.filter((v) => /^been_/.test(v.id)).map((v) => [v.id, true])), town_full: Object.fromEntries(S.vars.filter((v) => /^town_/.test(v.id)).map((v) => [v.id, v.max])),
    on_air: { cast_on: true }, trio: { cast_on: true, cast_with: '다 같이', b_in: true, c_in: true }, jackpot: { cast_best: 60 }, lounge: { cast_goal: 8 }, subs_first: { subs: 80 }, subs_top: { subs: 1600 }, free_seen: { cast_on: true, free_who: PEOPLE[0].name, cast_who: PEOPLE[0].name }, home_meal: { dish_days: 1 }, meals: { dish_days: 30 }, turkey: { upg_ranch: 3 }, stars: { went: '천문 관측소' },
    penny: { credits: 0 }, snow_bath: { went: '온천', weather: '눈' }, day_off: { b_in: true, a_did: '휴식', b_did: '휴식' }, own_feet: { debt: 0 },
    peace_trips: { difficulty: '평화', trip_days: 10 }, peace_smiles: { difficulty: '평화', ...ALL_IN, ...Object.fromEntries(PEOPLE.map((p) => [`${p.id}_mood`, 90])) }, peace_fests: { difficulty: '평화', ...Object.fromEntries(FT.FESTS.map((id) => [`saw_${id}`, true])) },
    norm_first: { interest_paid: true }, norm_credit: { rent_run: 26 }, norm_year: { debt: 0, debt0: T.start.debt }, hard_hand: { difficulty: '하드코어', [`${A0}_sk_honey`]: 280 }, hard_clean: { difficulty: '하드코어', fine_days: 60 }, hard_year: { difficulty: '하드코어', debt: 0, debt0: T.start.debt },
    hell_four: { difficulty: '지옥', ...Object.fromEntries(Object.keys(FT.HITS).map((k) => [`hit_${k}`, true])) }, hell_market: { difficulty: '지옥', up_best: 2000 }, hell_winter: { difficulty: '지옥', calm_days: 90, time_epoch: DAY0 + 335 * 1440 }, hell_years: { difficulty: '지옥', debt: 0, debt0: T.start.debt }, hell_top: { difficulty: '지옥', debt: 0, debt0: T.start.debt },
  };
  const earned = (vars, tune) => { const st = unfeat(engine.reconcileState(S, fresh(S, vars))); if (tune) tune(st); return [engine.earn(S, st, 'send').map((x) => x.id), st]; };
  check('업적 — 하나하나 이룰 수 있고, 새 판에서는 하나도 안 이뤄져 있다', () => {
    const ids = S.achievements.items.map((x) => x.id), none = earned({})[0], start = engine.earn(S, unfeat(engine.reconcileState(S, arrive(S))), 'send').map((x) => x.id);
    const bad = ids.filter((id) => !FEAT_PROBE[id] || !earned(FEAT_PROBE[id], (st) => { if (id === 'snacks') st.ach.n.snacks = 19; })[0].includes(id)), left = Object.keys(FEAT_PROBE).filter((id) => !ids.includes(id));
    return [!bad.length && !left.length && !none.length && !start.length, J({ 못이룸: bad, 남음: left, 새판: none, 첫화면: start }) + ` ${ids.length}개`];
  });
  check('난이도 업적 — 열넷. 이루는 값이 다 갖춰져도 제 난이도에서만 이뤄지고, 하나 모자라면 안 이뤄진다', () => {
    const own = S.achievements.items.filter((x) => x.modes), wrong = own.flatMap((x) => LV.NAMES.filter((n) => earned({ ...FEAT_PROBE[x.id], difficulty: n })[0].includes(x.id) !== x.modes.includes(n)).map((n) => x.id + '@' + n));
    const short = { peace_trips: { trip_days: 9 }, peace_smiles: { [`${PEOPLE[1].id}_mood`]: 89 }, peace_fests: { [`saw_${FT.FESTS[7]}`]: false }, norm_credit: { rent_run: 25 }, hard_hand: { [`${A0}_sk_honey`]: 279 }, hard_clean: { fine_days: 59 }, hell_four: { hit_flu: false }, hell_market: { up_best: 1999 }, hell_winter: { calm_days: 89 }, hell_top: { debt: 1 } };
    const near = Object.entries(short).filter(([id, v]) => earned({ ...FEAT_PROBE[id], ...v })[0].includes(id)).map((x) => x[0]), n = LV.NAMES.map((m) => own.filter((x) => J(x.modes) === J([m])).length);
    return [J(n) === J([3, 3, 3, 5]) && !wrong.length && !near.length && own.every((x) => x.group === '난이도'), J({ 난이도마다: n, 새는것: wrong, 모자란데이룸: near })];
  });
  check('난이도 업적 — 기한은 그 주 일요일까지. 3만으로 하던 판은 안 된다', () => {
    const got = Object.entries(FT.WEEKS).map(([m, w]) => { const id = { 보통: 'norm_year', 하드코어: 'hard_year', 지옥: 'hell_years' }[m], at = (day, more) => earned({ difficulty: m, debt: 0, debt0: T.start.debt, time_epoch: DAY0 + day * 1440, ...more })[0].includes(id); return [w, at(7 * w), at(7 * w + 1), at(7 * w, { debt0: 0 })]; });
    return [J(got) === J([[52, true, false, false], [78, true, false, false], [104, true, false, false]]) && !earned({ difficulty: '지옥', debt: 0, debt0: 0 })[0].includes('hell_top'), J(got)];
  });
  check('난이도 업적의 셈 — 나들이 · 불량 없는 날 · 이자를 낸 주가 밤마다 맞게 쌓인다', () => {
    let st = fresh(Q0(), {}), trips = 0, fine = 0; for (let i = 0; i < 21; i++) { st = turn(Q0(), st, { arm: ['sleep'] }).state; if (st.vars.went !== '—') trips++; fine = PEOPLE.some((p) => st.vars[`${p.id}_res`] === '불량') ? 0 : fine + 1; }
    const end = (v) => turn(Q0(), SUNDAY({ free_weeks: 0, rent_run: 5, up_sold: 70, up_best: 70, ...v }), { arm: ['sleep'] }).state.vars, a = end({ interest_paid: true }), b = end({ interest_paid: false }), c = end({ interest_paid: false, free_weeks: 2 });
    return [trips > 0 && st.vars.trip_days === trips && st.vars.fine_days === fine && J([a, b, c].map((v) => v.rent_run)) === J([6, 0, 5]) && a.up_sold === 0 && a.up_best === 70, J([st.vars.trip_days, trips, st.vars.fine_days, fine, a.rent_run, b.rent_run, c.rent_run, a.up_sold, a.up_best])];
  });
  check('난이도 업적의 셈 — 오른 품목을 판 돈만 센다: 출하 · 납품 · 행상 · 큰 장. 지옥의 나쁜 일은 겪은 것마다 적힌다', () => {
    const { evaluate } = SC.require('expr'), up = MARKETS.find((m) => m.text.includes('우유 +2')).text, down = MARKETS.find((m) => m.text.includes('우유 −2')).text, sold = (market, id, v = {}) => { const r = engine.runInstant(S, SUNDAY({ milk: 10, milk_val: 80, order_good: '우유', order_left: 5, up_sold: 0, up_best: 0, market, ...v }), id); return [r.done, r.state.vars.up_sold, r.state.vars.up_best]; };
    const got = [sold(up, 'sell_milk'), sold(down, 'sell_milk'), sold(up, 'deliver'), sold(down, 'deliver')], both = engine.runInstant(S, engine.runInstant(S, SUNDAY({ milk: 10, milk_val: 80, order_good: '우유', order_left: 5, up_sold: 0, up_best: 0, market: up }), 'deliver').state, 'sell_milk').state.vars.up_sold;
    const ev = (id, v) => { const e = S.rules.randomEvents.table.find((x) => x.id === id), st = fresh(S, v), f = e.effects.find((x) => x.set === 'up_sold'); return [evaluate(f.expr, engine.makeLookup(S, st.vars), null), e.effects.indexOf(f) < e.effects.findIndex((x) => /^(liquor|honey)$/.test(x.set))]; };
    const L = MARKETS.find((m) => m.text.includes('술 +6')).text, H = MARKETS.find((m) => m.text.includes('꿀 +4')).text, over = T.events, man = ev('merchant', { liquor: 10, liquor_val: 240, market: L }), fair = ev('market_day', { honey: 10, honey_val: 170, market: H });
    const hells = S.rules.randomEvents.table.filter((e) => e.id.startsWith('hell_')), miss = hells.filter((e) => !e.effects.some((f) => f.set === `hit_${e.id.split('_')[1]}` && f.expr === 'true')).map((e) => e.id);
    return [J(got) === J([[true, 100, 100], [true, 0, 0], [true, 50, 50], [true, 0, 0]]) && both === 100 && J(man) === J([240 + 60 + 10 * over.merchant.over, true]) && J(fair) === J([170 + 40 + 10 * over.market_day.over, true]) && !miss.length, J([got, both, man, fair, miss])];
  });
  check('업적 — 하루 마감이 세는 것: 집밥 · 무탈한 날은 쌓이고, 쓰러지면 처음부터', () => {
    const night = (vars) => turn(Q0(), fresh(Q0(), { calm_days: 9, dish_days: 4, ...vars }), { arm: ['sleep'] }).state.vars, a = night({ ...menu('콩 스튜'), bean: 20 }), b = night(menu()), c = night({ [`${A0}_cond`]: 0, [`${A0}_job`]: '우유' });
    return [a.calm_days === 10 && a.dish_days === 5 && b.dish_days === 4 && c.calm_days === 0, J([a.calm_days, a.dish_days, b.dish_days, c.calm_days])];
  });
  check('업적 — 금과 사파이어만 식구들 기분이 오르고 돈 · 명성은 그대로. 인물에게는 큰일만 전해진다', () => {
    const st = unfeat(fresh(S, { b_in: true, a_mood: 50, b_mood: 97 })); let s = turn(Q0(), st).state; const was = { ...s.vars }; s.vars.debt = 0; const r = turn(Q0(), s), v = r.state.vars, ids = r.state.ach.now.map((x) => x.id).sort();
    return [J(ids) === J(['debt_free', 'half_debt', 'norm_year', 'own_feet']) && v.a_mood === Math.min(100, was.a_mood + 20) && v.b_mood === 100 && v.credits === was.credits && v.fame === was.fame && /\[큰일\]/.test(r.send.promptBlock) && !/절반/.test(/\[큰일\].*/.exec(r.send.promptBlock)[0]), J([ids, was.a_mood, v.a_mood, v.b_mood, /\[큰일\].*/.exec(r.send.promptBlock)?.[0]])];
  });
  check('업적 — 실제로 보름을 살면 몇 개는 이뤄지고, 한 번에 넷 넘게 터지지 않는다', () => {
    let st = unfeat(fresh(Q0(), { ...menu('콩 스튜'), bean: 30 })), most = 0; const at = [];
    for (let i = 0; i < 15; i++) { const w = engine.makeLookup(S, st.vars)('weekday'), sell = w === '일' && st.vars.milk > 0 ? ['sell_milk'] : []; st = turn(Q0(), st, { arm: [...sell, 'sleep'] }).state; most = Math.max(most, st.ach.now.length); if (st.ach.now.length) at.push(`${i + 1}일 ${st.ach.now.map((x) => x.id)}`); }
    return [Object.keys(st.ach.got).length >= 2 && most <= 4, at.join(' · ')];
  });
  check('업적 — 업적 앱이 태블릿에 있고, 난이도가 기록에 남는다', () => { const [, st] = earned({ wk_sell: 5, difficulty: '지옥' }); return [S.party.tabs.some((t) => t.panel === 'achievements') && st.ach.got.first_sale?.m === '지옥' && /주차 .요일/.test(st.ach.got.first_sale.a), J(st.ach.got)]; });
  check('방송 연출 — 나가는 사람마다 눈 자리가 있고, 그 그림이 카드에 있다', () => {
    const F = S.stream.fx.faces, names = new Set(J(require('./에셋-이름.json')).match(/"[^"]+"/g).map((x) => x.slice(1, -1))), pics = F.filter((f) => f.who.includes('.')), who = S.assets.packs.filter((p) => p.id.endsWith('_face')).map((p) => p.slots[0].values[0]);
    return [who.every((w) => F.some((f) => f.who === w)) && pics.length >= who.length * 2 && (!names.size || pics.every((f) => names.has(f.who))), `${who.length}명 · 그림 ${pics.length}장 · 없는 것 ${pics.filter((f) => !names.has(f.who)).map((f) => f.who)}`];
  });
  check('방송 — 표정 그림만 있는 셋째 사람도 봇에 들어가고, 라이브 무대에 셋이 선다', () => {
    const third = { id: 'c', name: '셋째', key: 'third', outfit: 'casual', start: false, job: '식수', rest: '2일', likes: '채소', snack: '젤리', goods: '아로마 캔들' }, people = [...DUO, third], face = PICS[DUO[0].key].face;
    const Q3 = buildSchema(people, { ...Object.fromEntries(DUO.map((p) => [p.key, PICS[p.key] || PICS[DUO[0].key]])), third: { face, scene: [] } }), v = validateSchema(Q3);
    const st = air(Q3, go(Q3, { b_in: true, c_in: true, cast_who: '셋째' }).state).st, tag = (p) => `<img="${p.key}.${p.outfit}.${face[0]}">\n\n"말."`;
    const html = vn.renderVnMessage(people.map(tag).join('\n\n'), { cfg: vn.vnConfig(Q3), n: 1, assetSet: null, picks: new Map(), packs: Q3.assets.packs, startWords: null, endWords: { place: '', time: '', weather: '' }, startPlace: null, endPlace: null, moveAnchor: null, prevChars: [], statusHtml: '', statusTop: false, buttons: [], fsOk: true, fs: null, cast: { live: st.stream.live, chat: st.stream.chat } }).html;
    const last = [...html.matchAll(/sim-vn-l-(\d+)[^"]*sim-vn-k3"/g)].length;
    return [!v.errors.length && Q3.assets.packs.filter((p) => p.id.startsWith('third')).length === 1 && st.stream.live.host === '셋째' && last >= 1, `${v.errors.map((e) => e.path + ' ' + e.message).slice(0, 3)} 팩 ${Q3.assets.packs.map((p) => p.id)} · 셋이 선 층 ${last}`];
  });
}

console.log('━━ 상태창 · 현황 · 보조 ━━');
{
  const { renderStatusHtml } = SC.require('render');
  check('상태창 — 미치환 0, 숫자 시각 없음, 사람마다 한 장', () => {
    const text = (sch, vars) => String(renderStatusHtml(sch, fresh(sch, vars))).replace(/<style[\s\S]*?<\/style>/g, '');
    const a = text(S, {}), b = text(TWO, { b_in: true });
    return [!/\{[a-z_]+\}|undefined|NaN/.test(a + b) && !/\d\d:\d\d/.test(a) && a.includes('아침') && a.includes('기분') && b.includes('카나타'), `${a.length} · ${b.length}자`];
  });
  check('현황 — 어제 한 일과 등급이 모델에게 간다 · 숫자 시각은 보조만', () => {
    const Q = quiet(), s = turn(Q, fresh(Q, { ...menu(), a_cond: 100 }), { arm: ['sleep'] }), p = String(s.send.promptBlock);
    const aux = String(engine.buildAuxPrompt(S, fresh(S), '아즈키가 웃었다.', '안녕', ''));
    const need = ['지난 하루 우유 12병 ' + s.state.vars.a_res, '소지금 600cr', '(화) 아침', '[결]', '[숫자]', '[사람]', '[장면]'], miss = need.filter((w) => !p.includes(w));
    return [!miss.length && !/\d\d:\d\d/.test(p) && aux.includes('07:00') && aux.includes('day_passed') && !aux.includes('skip_day') && aux.includes('밤을 새워 날이 밝'), miss.join(', ') || '다 있음'];
  });
  check('보조 요청의 시스템 관리 항목에 재고와 돈이 들어 있다', () => {
    const p = String(engine.buildAuxPrompt(TWO, fresh(TWO, { b_in: true }), '아즈키가 웃었다.', '안녕', '')), l = p.split('\n').find((x) => x.includes('시스템 관리 항목')) || '';
    const miss = ['우유', '꿀', '술', '식수', '연료', '사료', '소지금', '빚'].filter((w) => !l.includes(w));
    return [!miss.length, miss.join(', ') || l.slice(0, 90)];
  });
  check('변화 카드 — 굴림 같은 장부용 값은 안 뜨고 생산과 컨디션이 뜬다', () => {
    const Q = quiet(), r = engine.sendPhase(Q, engine.toggleAction(Q, fresh(Q, { ...menu(), a_cond: 100 }), 'sleep').state, { rng: seededRng('t', 3, 's') });
    const t = String(renderStatusHtml(Q, r.state, r.changeLog)).split('sim-cards')[2] || String(renderStatusHtml(Q, r.state, r.changeLog)), card = t.replace(/<[^>]+>/g, ' ').slice(0, 700);
    return [!/굴림|우유 값|지난 품질|방금 산|오늘 돌봄/.test(card) && /우유\s+\+12병/.test(card) && /아즈키 컨디션\s+−10/.test(card), card.replace(/\s+/g, ' ').slice(0, 170)];
  });
  check('그림이 늦게 온 사람 — 하던 판에 새 봇을 덮어도 이어지고, 배양 후보로 뜬다', () => {
    const old = turn(quiet(), fresh(quiet(), { a_cond: 77, credits: 4321 }), { arm: ['sleep'] }).state, s = turn(quiet(TWO), old, {}).state;
    const n = sunday(TWO, {}), g = [s.vars.a_cond, s.vars.credits, s.vars.b_in, look(TWO, s, 'heads'), s.vars.milk, canDo(TWO, withVars(n, { credits: 2000, tank_pick: '카나타', bean: 8 }), 'grow_b')];
    return [J(g) === J([67, 4321, false, 1, old.vars.milk, true]), J(g)];
  });
  check('불량이 난 날 — "불량(전부 버림)"으로 전한다', () => { const t = look(S, fresh(S, { a_did: '꿀', a_res: '불량', a_got: 0 }), 'a_say'); return [t === '꿀 불량(전부 버림)', t]; });
}

console.log('━━ 🎬 VN 무대 ━━');
{
  const vn = SC.require('vn');
  const { mapView } = SC.require('map');
  const bgSet = assetsMod.assetNameSet(BG_NAMES);
  // 어댑터가 배경을 고르는 길 그대로 — 상태 → 낱말 → 이름 후보 → 실물에 있는 첫 이름
  const scene = (st) => vn.stateScene(S, vn.vnConfig(S), st, { makeLookup: engine.makeLookup, mapView });
  const bgOf = (st) => vn.pickBg(vn.bgCandidates(vn.vnConfig(S).bg.pattern, scene(st).words), bgSet);
  const at = (location, clock, weather) => {
    const [h, m] = clock.split(':').map(Number);
    const st = fresh(S, { location, weather });
    st.vars[SC.require('time').EPOCH_KEY] += (h * 60 + m - 420 + 1440) % 1440;   // 시계를 바로 놓는다 — 보조의 분으로는 자정을 못 넘긴다
    if (look(S, st, 'clock') !== clock) throw new Error(`시각 ${look(S, st, 'clock')} ≠ ${clock}`);
    return bgOf(st);
  };
  check('배경 이름 105개 — 폴더에서 뽑은 목록이 있으면 그것과 같다', () => {
    const real = NAMES.bg ? [...NAMES.bg].sort() : null;
    const bases = real && [...new Set(real.map(baseOf))].sort();
    const diff = real ? [...BG_NAMES.filter((n) => !bases.includes(n)).map((n) => '폴더에 없음 ' + n), ...bases.filter((n) => !BG_NAMES.includes(n) && !TOWN_BG.includes(n) && !STAR_NAMES.includes(n) && !Object.values(BG_WAIT).includes(n.slice(3))).map((n) => '표에 없음 ' + n)] : [];
    const town = bases ? TOWN_WORDS.filter((w) => bases.some((n) => n === `bg.${w}` || n.startsWith(`bg.${w}.`))).length : 0;
    return [BG_NAMES.length === 105 && diff.length === 0, diff.slice(0, 5).join(', ') || (real ? `폴더 ${real.length}장 · 마을 풍경 ${town}/${TOWN_WORDS.length}가지` : '표만 봄 — 폴더 목록은 집 PC에서 list-assets.js')];
  });
  check('VN 켜짐 · 정제소 장소 16곳과 날씨 넷의 낱말이 다 있다', () => {
    const c = vn.vnConfig(S);
    const enumOf = (id) => S.vars.find((v) => v.id === id).enum;
    const miss = [...enumOf('location').filter((x) => !c?.bg.places[x]), ...enumOf('weather').filter((x) => !c?.bg.weather?.[x])];
    return [!!c && miss.length === 0, miss.join(', ') || '다 있음'];
  });
  check('정제소 장소 × 24시간 × 날씨 넷 — 배경이 늘 있고, 105장이 다 한 번은 쓰인다', () => {
    const used = new Set(), none = [];
    for (const location of Object.keys(LOCATION_BG)) for (let h = 0; h < 24; h++) for (const weather of Object.keys(WEATHER_BG)) {
      const n = at(location, `${String(h).padStart(2, '0')}:00`, weather);
      if (n) used.add(n); else if (!BG_WAIT[location]) none.push(`${location} ${h}시 ${weather}`);
    }
    const idle = BG_NAMES.filter((n) => !used.has(n)), wait = Object.entries(BG_WAIT).every(([p, w]) => LOCATION_BG[p] === w && !at(p, '12:00', '맑음'));
    return [none.length === 0 && idle.length === 0 && wait, none[0] || idle.slice(0, 5).join(', ') || `${used.size}장`];
  });
  check('대사창 글자색 — 테마가 무슨 색을 주든 어두운 바탕에서 읽힌다 (대비 4.5 이상)', () => {
    const { C, VN } = require('./skin'), rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)), lum = (h) => { const [r, g, b] = rgb(h); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const low = ['say', 'tell', 'think', 'act', 'aside', 'head'].map((k) => [k, (lum(C[k]) + 0.05) / (lum('#12275a') + 0.05)]).filter((x) => !(x[1] >= 4.5)), miss = ['p', 'li', 'em', 'strong', 'h1', 'mark[risu-mark="quote1"]', 'mark[risu-mark="quote2"]'].filter((q) => !new RegExp(`\\.sim-vn-box ${q.replace(/[[\]]/g, '\\$&')}[,{]`).test(VN));
    return [!low.length && !miss.length, J([low, miss])];
  });
  check('자리마다 맞는 그림 — 새 판 숙소 07:00 · 비 오는 아침 · 저녁 · 밤 · 한 장짜리', () => {
    const want = [
      ['숙소', '07:00', '맑음', 'bg.quarters.dawn'], ['숙소', '07:00', '비', 'bg.quarters.day.rain'], ['숙소', '08:00', '맑음', 'bg.quarters.day.clear'],
      ['하역장', '07:00', '맑음', 'bg.dock.day.clear'], ['하역장', '05:00', '눈', 'bg.dock.night.snow'], ['배양조 구역', '16:59', '흐림', 'bg.tanks.day.cloudy'],
      ['밭', '17:00', '맑음', 'bg.farm.evening.clear'], ['밀브룩', '20:00', '비', 'bg.millbrook.night.rain'], ['보일러실', '23:00', '눈', 'bg.boiler'], ['욕실', '21:00', '비', 'bg.bath'], ['휴게실', '19:00', '맑음', 'bg.lounge'],
    ];
    const wrong = want.map(([p, c, w, n]) => [p, c, w, n, at(p, c, w)]).filter((r) => r[3] !== r[4]);
    return [bgOf(fresh(S)) === 'bg.quarters.dawn' && wrong.length === 0, wrong.map((r) => r.join(' ')).join(' / ') || `${want.length + 1}가지`];
  });
  check('🌙 · ⏩ 뒤의 아침은 숙소에서 시작한다 (하역장에서 잠들어도)', () => {
    const a = engine.sendPhase(S, engine.toggleAction(S, fresh(S, { location: '하역장' }), 'sleep').state, { rng: seededRng('tycoon', 'vn', 's') }).state;
    const Q = quiet();
    const b = turn(Q, fresh(Q, { location: '하역장' }), { ff: true }).state;
    return [a.vars.location === '숙소' && b.vars.location === '숙소' && /^bg\.quarters\./.test(bgOf(a)), J({ 하루마감: bgOf(a), 빨리가기: b.vars.location })];
  });
  check('화면 색 — 흰 바탕이 없고, 세 화면 다 다크 모드가 손대지 않는다 (누구에게나 같은 색)', () => {
    const css = { 태블릿: S.party.css, 상태창: S.statusUI.customCSS, 대화창: S.vn.css, 지도: S.map.css }, lum = (h) => { const n = h.length === 4 ? [...h.slice(1)].map((c) => c + c) : h.slice(1).match(/../g); return n.map((x) => parseInt(x, 16)).reduce((a, x, i) => a + x * [0.299, 0.587, 0.114][i], 0); };
    const white = Object.entries(css).flatMap(([k, c]) => [...c.matchAll(/(?:background(?:-color)?|--sct-(?:case|tile|btn|chip|card|bar|screen)):([^;}]*)/g)].flatMap((m) => (m[1].match(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/g) || []).filter((h) => lum(h) > 205).map((h) => `${k} ${h}`)));
    const roots = [[css.태블릿, '.sct{'], [css.상태창, '.sim-status{'], [css.대화창, '.sim-vn-frame{']].filter(([c, r]) => !c.includes(r + 'color-scheme:only dark')).map((x) => x[1]);
    return [!white.length && !roots.length, [...white, ...roots].join(', ') || '바탕 다 어두움'];
  });
  check('무대 날씨 — 비 · 눈은 바깥 그림에만, 무더위는 맑은 폭염 낮에만', () => {
    const sky = (vars, h) => { const st = fresh(S, { weather: '맑음', temp: 20, ...vars }); st.vars[SC.require('time').EPOCH_KEY] += (h - 7) * 60; return scene(st).sky; }, bad = [], T0 = 12;
    const all = S.vars.find((v) => v.id === 'location').enum;
    for (const location of all) { const out = !INDOOR.includes(location); if (sky({ location, weather: '비' }, T0) !== (out ? 'rain' : '') || sky({ location, weather: '눈' }, T0) !== (out ? 'snow' : '') || sky({ location }, T0) !== '') bad.push(location); }
    const hot = [['밭', 12, '맑음'], ['밭', 22, '맑음'], ['밭', 12, '흐림'], ['숙소', 12, '맑음']].map(([location, h, weather]) => sky({ location, weather, temp: 36 }, h));
    return [!bad.length && all.length === 47 && INDOOR.length === 21 && INDOOR.every((x) => all.includes(x)) && J(hot) === J(['heat', '', '', '']), J([bad, all.length, INDOOR.length, hot])];
  });
  check('표정 효과 — 적은 표정이 모두 모든 사람에게 있고, 두 효과에 겹치지 않는다', () => {
    const m = S.vn.fx.mood, all = Object.values(m).flat(), miss = READY.flatMap((p) => { const have = new Set(NAMES.people[p.key].face.map((n) => n.split('.')[2])); return all.filter((v) => !have.has(v)).map((v) => `${p.name} ${v}`); });
    const text = fs.readFileSync(__dirname + '/시험본문/표정-구경.txt', 'utf8'), seen = new Set(vn.extractCuts(text, S.assets.packs, {}).cuts.filter((c) => c.kind === 'img').map((c) => vn.moodOf(vn.vnConfig(S), S.assets.packs.find((p) => p.id === c.pack), c.name)));
    return [!miss.length && new Set(all).size === all.length && ['pop', 'shake', 'close', 'sink', null].every((k) => seen.has(k)), miss.join(', ') || `${all.length}가지 · 구경 본문에 ${[...seen].join(' ')}`];
  });
  check('표정 소리 — 움직이는 표정마다 하나씩, mp3가 소리/에 다 있고 구경 본문에서 다 난다', () => {
    const cfg = vn.vnConfig(S), list = cfg.fx.sound, of = list.flatMap((r) => r.of), files = fs.readdirSync(__dirname + '/소리').filter((f) => /\.mp3$/.test(f)).map((f) => f.slice(0, -4));
    const text = fs.readFileSync(__dirname + '/시험본문/소리-구경.txt', 'utf8'), cuts = vn.extractCuts(text, S.assets.packs, {}).cuts.filter((c) => c.kind === 'img'), pack = (c) => S.assets.packs.find((p) => p.id === c.pack);
    const seen = cuts.map((c) => vn.soundOf(cfg, pack(c), c.name, new Set(files))), calm = cuts.filter((c, i) => i % 2 === 0).every((c) => !vn.moodOf(cfg, pack(c), c.name)), real = new Set(READY.flatMap((p) => NAMES.people[p.key].face.map((n) => n.replace(/\.\d+$/, ''))));
    return [J([...of].sort()) === J(Object.values(S.vn.fx.mood).flat().sort()) && J(files.sort()) === J(list.map((r) => r.name).sort()) && files.length === new Set(seen.filter(Boolean)).size && seen.filter(Boolean).length === of.length && calm && cuts.every((c) => real.has(c.name)), `표정 ${of.length} · 소리 ${files.length} · 본문 ${seen.filter(Boolean).length}번`];
  });
  check('시험본문 · 날씨-구경 — 지시마다 그 장소 · 시간 · 날씨의 그림이 있고, 적힌 인물 그림도 다 있다', () => {
    const text = fs.readFileSync(__dirname + '/시험본문/날씨-구경.txt', 'utf8'), cfg = vn.vnConfig(S), cues = vn.extractCuts(text, S.assets.packs, {}).cuts.filter((c) => c.cue);
    let st = fresh(S); const real = NAMES.bg ? new Set(NAMES.bg) : null, places = S.vars.find((v) => v.id === 'location').enum;
    const got = cues.map((c) => { st = vn.cueState(S, cfg, st, c.cue); const sc = scene(st), name = vn.bgCandidates(cfg.bg.pattern, sc.words)[0]; return { cue: c.cue, name, sky: sc.sky, ok: places.includes(sc.place) && /^bg\.[a-z_]+\.(day|evening|night)\.(clear|rain|snow)$/.test(name || '') && (!real || real.has(name)) }; });
    const people = [...text.matchAll(/<img="(\w+)\.([\w.]+)">/g)].filter((m) => NAMES.people[m[1]] && !NAMES.people[m[1]].face.some((n) => n === `${m[1]}.${m[2]}` || n.startsWith(`${m[1]}.${m[2]}.`))).map((m) => m[0]);
    return [got.length === 11 && got.every((g) => g.ok) && !people.length && J([...new Set(got.map((g) => g.sky))].sort()) === J(['', 'heat', 'rain', 'snow']), J(got.filter((g) => !g.ok)) + people.join() + ' ' + got.map((g) => g.sky || '-').join(' ')];
  });
  check('장소를 옮긴 응답 — 보조에게 move_at을 묻고, 그 자리부터 배경이 바뀐다', () => {
    const text = '<img="azki.nude.smile">\n"일하러 가요, 매니저님."\n\n둘은 배양조 앞에 섰다.\n\n<img="azki.nude.curious">\n"온도가 좀 낮네요."';
    const ask = J(engine.buildAuxPrompt(S, fresh(S), text, '일하러 가자', '')).includes('move_at');
    const st0 = fresh(S);
    const st1 = turn(S, st0, { changes: { location: '배양조 구역', skip_min: 90, move_at: '둘은 배양조 앞에 섰다' } }).state;
    const from = scene(st0), end = scene(st1);
    const r = vn.renderVnMessage(text, {
      cfg: vn.vnConfig(S), n: 1, assetSet: assetsMod.assetNameSet([...NAMES.people.azki.face, ...NAMES.people.azki.scene, ...BG_NAMES]), picks: new Map(), packs: S.assets.packs,
      startWords: from.words, startPlace: from.place, endWords: end.words, endPlace: end.place, moveAnchor: st1.meta.vnMove?.anchor ?? null,
      prevChars: [], statusHtml: '', statusTop: false, buttons: [], fsOk: false, fs: null,
    });
    const bgs = [...new Set(String(r.html).match(/bg\.[a-z_.]+/g) || [])];
    return [ask && J(bgs) === J(['bg.quarters.dawn', 'bg.tanks.day.clear']), J({ ask, bgs })];
  });
}

console.log('━━ 🎲 휴게실 오락 ━━');
{
  const P = SC.require('party'), TIME = SC.require('time');
  const at = (sch, m, d, vars = {}) => fresh(sch, { time_epoch: TIME.epochFrom({ y: 2187, m, d, h: 10, mi: 0 }), order_good: '우유', order_left: 45, order_weeks: 2, a_cond: 50, a_mood: 50, ...vars });
  const day = (vars) => at(D, 4, 8, vars), D = JSON.parse(J(TWO));
  delete D.rules.randomEvents;
  const roll = (sch, st, r = 0) => engine.outputPhase(sch, st, {}, {}, { rng: () => r }).state;
  const say = (st) => String(engine.sendPhase(D, st, { rng: () => 0 }).promptBlock);
  check('휴게실 오락 — 상점 8종의 단계·가격·장부·배송과 중복 구매 방지', () => {
    const wrong = [], names = ['cards', 'chess', 'board', 'darts', 'console', 'karaoke', 'pool', 'vr'];
    for (const [i, id] of names.entries()) {
      const lv = Math.floor(i / 2), cost = [30, 50, 120, 150, 350, 500, 800, 1200][i], way = 'way_' + id, it = 'it_' + id;
      const st = fresh(D, { credits: 2000, upg_lounge: lv }), buy = (s) => P.applyUpgrade(D, s, way), r = buy(st);
      if (!r.ok || (lv && buy(withVars(st, { upg_lounge: lv - 1 })).ok) || buy(withVars(st, { credits: cost - 1 })).ok) { wrong.push(id); continue; }
      const paid = withVars(st, r.changes), next = turn(D, paid, { arm: ['sleep'] }).state;
      if (paid.vars.wk_gift !== cost || paid.vars.credits !== 2000 - cost || paid.vars[it] || buy(paid).ok || next.vars[way] || next.vars[it] !== 1 || buy(next).ok) wrong.push(id);
    }
    const shop = screen(D, day({ it_cards: 1 }), 'mail');
    return [!wrong.length && shop.includes('트럼프') && shop.includes('보유') && shop.includes('휴게실 3단계부터 · 한 번만 구매') && shop.includes('60%') && !/[{}]/.test(shop), J(wrong)];
  });
  check('휴게실 오락 — 일요일·쉬는 공휴일, 60과 61의 경계, 성공·실패 모두 하루 한 번', () => {
    const v = { it_cards: 1 }, hit = roll(D, day(v), 0.599), miss = roll(D, day(v), 0.60);
    const no = [day(), day({ way_cards: 1 }), fresh(D, v), at(D, 5, 1, { ...v, over: true }), day({ ...v, a_down: 1 }), day({ ...v, grow_who: '아즈키', grow_left: 3 }), day({ ...v, location: '언덕 전망대' }), day({ ...v, cast_on: true })];
    const n = [hit, roll(D, hit), miss, roll(D, miss), roll(D, at(D, 5, 1, v))].map((s) => s.vars.a_mood);
    const bad = no.map((st) => roll(D, st).vars.game_item);
    return [J(n) === J([54, 54, 50, 50, 54]) && bad.every((x) => x === '') && say(hit).includes('[휴게실 놀이]') && say(hit).includes('매니저') && !say(roll(D, hit)).includes('[휴게실 놀이]'), J([n, bad])];
  });
  check('휴게실 오락 — 단계별 회복, 두 사람만, 100 상한, 후원 보드게임도 한 종류', () => {
    const rows = [0, 1, 2, 3].map((lv) => {
      const st = day({ upg_lounge: lv, b_in: true, b_cond: 99, b_mood: 99, it_cards: 1, it_chess: 1 });
      const s = roll(D, st), v = s.vars;
      return [v.a_cond, v.a_mood, v.b_cond, v.b_mood, v.game_a !== v.game_b && !!v.game_b];
    });
    const gift = day({ cast_goal: 2 }), g = roll(D, gift);
    const many = at(S, 4, 8, { it_cards: 1, ...Object.fromEntries(READY.flatMap((p) => [[p.id + '_in', true], [p.id + '_mood', 50]])) });
    const team = roll(S, many, 0.35), changed = READY.filter((p) => team.vars[p.id + '_mood'] !== 50).map((p) => p.name);
    return [J(rows) === J([[52,54,100,100,true], [52,55,100,100,true], [53,55,100,100,true], [53,56,100,100,true]]) &&
      g.vars.game_item === '보드게임' && !P.applyUpgrade(D, withVars(gift, { upg_lounge: 1 }), 'way_board').ok && changed.length === 2 && changed.every((x) => [team.vars.game_a, team.vars.game_b].includes(x)), J([rows, g.vars.game_item, changed])];
  });
  check('휴게실 오락 — 여덟 물건의 24개 장면, 다음 날로 초대가 넘어가지 않고 다음 주에는 다시 뽑는다', () => {
    const q = { ...D, rules: { events: D.rules.events.filter((e) => e.id.startsWith('game_')), onTurn: D.rules.onTurn } };
    const lines = new Set(), wrong = [], all = Object.fromEntries(T.games.items.map((x) => ['it_' + x.v, 1]));
    for (const [i, x] of T.games.items.entries()) for (let j = 0; j < 3; j++) {
      // 발동 → 물건 → 첫 사람 → 둘째 사람 → 장면
      const dice = [0, (i + 0.5) / T.games.items.length, 0, 0, (j + 0.5) / 3];
      const st = engine.outputPhase(q, day({ ...all, upg_lounge: 3 }), {}, {}, { rng: () => dice.shift() ?? 0 }).state;
      const story = look(q, st, 'game_story'), prompt = say(st);
      lines.add(story);
      if (st.vars.game_item !== x.name || !story || !prompt.includes(story) || st.vars.a_mood !== 56) wrong.push([x.name, j]);
    }
    const s = roll(D, day({ it_cards: 1 })), morning = turn(D, s, { arm: ['sleep'] }).send;
    const next = roll(D, withVars(s, { time_epoch: s.vars.time_epoch + 7 * 1440 }));
    return [!wrong.length && lines.size === 24 && !String(morning.promptBlock).includes('[휴게실 놀이]') && next.vars.a_mood === 58, J([wrong, lines.size, next.vars.a_mood])];
  });

  // 🕹️ 놀이판(rev 67) — 그 판을 태블릿의 [휴게실]에서 구경하거나 같이 한다. 화면은 테스트/test-arcade-ui.js가 크롬에서 본다
  const ARC = SC.require('arcade'), ROOM = SC.require('playroom'), WATCH = SC.require('playwatch'), WV = SC.require('playwatchview'), { SCREEN } = require('./games');
  const hit = (vars) => roll(D, day({ b_in: true, b_cond: 60, b_mood: 60, ...vars }));
  check('놀이판 — 노는 날에 그날 꺼낸 물건의 종목만 열리고, 닫힌 날은 까닭을 말한다', () => {
    const v = ARC.arcadeView(D, hit({ it_cards: 1 })), shut = [day(), at(D, 4, 9, { it_cards: 1 }), roll(D, day({ it_cards: 1 }), 0.99)].map((st) => { const x = ARC.arcadeView(D, st); return [x.open, x.closed, x.games.length]; });
    return [v.open && v.item === '트럼프' && J(v.games.map((g) => g.id)) === J(['thief', 'poker']) && v.players.length === 2 && v.me === '매니저' && shut.every((x) => !x[0] && !x[2]) && shut[0][1].includes('오락용품이 아직 없어요') && shut[1][1].includes('일요일과 쉬는 공휴일') && shut[2][1].includes('안 꺼냈어요') && !/[{}]/.test(J(shut)), J([v.games.map((g) => g.id), v.players, shut])];
  });
  check('놀이판 — 물건 여덟 가지의 종목. 보드게임과 노래방 기기는 화면 없이 글로만', () => {
    const got = Object.fromEntries(T.games.items.map((x) => { const v = ARC.arcadeView(D, hit({ ['it_' + x.v]: 1 })); return [x.v, [v.item === x.name, v.games.map((g) => g.id).join(' '), v.plain.map((p) => p.note).join()]]; }));
    const want = { cards: 'thief poker', chess: 'chess omok', board: '', darts: 'darts', console: 'fleet race fight', karaoke: '', pool: 'pool', vr: 'fleet race fight' };
    return [Object.entries(want).every(([k, g]) => got[k][0] && got[k][1] === g && (g ? !got[k][2] : got[k][2].includes('이야기로만'))) && J(Object.keys(SCREEN)) === J(T.games.items.map((x) => x.v)), J(got)];
  });
  check('놀이판 — 손짓한 날은 같이 하거나 대타를 맡기고, 둘이서 노는 날은 구경만. 혼자 노는 날은 늘 부른다', () => {
    const two = hit({ it_chess: 1 }), alone = roll(D, day({ it_chess: 1 })), of = (st) => ARC.arcadeView(D, st).games[0], no = of(withVars(two, { game_invite: false })), yes = of(withVars(two, { game_invite: true })), one = of(alone);
    return [!no.play.ok && !no.stand.ok && no.watch.ok && no.play.why.includes('둘이서 노는 판') && yes.play.ok && yes.stand.ok && yes.watch.ok && alone.vars.game_b === '' && alone.vars.game_invite === true && one.play.ok && one.stand.ok && !one.watch.ok && one.watch.why.includes('혼자라'), J([no, one])];
  });
  check('놀이판 — 대타로 둔 판도 매니저의 판이다. 끝난 한 줄이 다음 글에 한 번 실리고 비워지며, 날이 넘어가면 안 실린다', () => {
    const s = hit({ it_chess: 1 }), t = ARC.arcadeTable(D, s, { game: 'omok', mode: 'stand' }, 'x'), g = ROOM.GAMES.omok.make(t.seed, t.ps); let n = 0; while (!g.over && n++ < 5000) g.act(g.think());
    const out = ARC.record(D, s, { game: 'omok', line: g.line(), win: g.win, lose: g.win < 0 ? -1 : 1 - g.win, names: t.names }), told = withVars(s, out.changes), p1 = say(told), after = roll(D, told), late = say(withVars(told, { time_epoch: told.vars.time_epoch + 1440 }));
    return [t.auto && t.names.includes('매니저') && t.ps.find((p) => p.me).skill === T.games.play.stand && out.changes.game_result.startsWith('오목: ') && out.line.includes('매니저') && p1.includes('[휴게실 결과]') && p1.includes(out.line) && after.vars.game_result === '' && !say(after).includes('[휴게실 결과]') && !late.includes('[휴게실 결과]') && told.arcade.n === 1, J([t.names, out.line])];
  });
  check('놀이판 — 식구마다 솜씨 · 버릇 · 모습 · 한마디가 있고, 여덟 표정의 얼굴 그림이 카드에 다 있다', () => {
    const cfg = ARC.arcadeConfig(S), pics = new Set(Object.values(NAMES.people).flatMap((p) => p.face)), bad = [];
    for (const p of READY) {
      const q = cfg.people.find((x) => x.name === p.name), y = p.play;
      if (!q || !y || Object.keys(q.lines).length !== ARC.LINES.length || Object.values(q.lines).some((l) => l.some((x) => !x.trim())) || ['start', 'good', 'bad'].some((k) => q.lines[k].length < 2) || !q.faces || ARC.MOODS.some((m) => !pics.has(q.faces[m])) || !/^#[0-9a-f]{6}$/.test(q.look.hair || '') || !ARC.STYLES.includes(q.look.style) || !ARC.FITS.includes(y.fit) || [y.skill, y.nerve, y.leak, y.bluff].some((v) => !(v >= 0 && v <= 1))) bad.push(p.name);
    }
    return [!bad.length && cfg.people.length === READY.length && cfg.shelf.length === T.games.items.length && new Set(READY.map((p) => p.play.color)).size === READY.length, J(bad)];
  });
  check('놀이판 — 아홉 종목이 이 봇의 식구로 끝까지 돌고, 구경하는 판은 다시 돌려도 같은 줄이다. 카드놀이는 넷이 앉고 다트는 앉은 둘이 한다', () => {
    const base = roll(S, at(S, 4, 8, { upg_lounge: 3, ...Object.fromEntries(T.games.items.map((x) => ['it_' + x.v, 1])), ...Object.fromEntries(READY.flatMap((p) => [[p.id + '_in', true], [p.id + '_mood', 50], [p.id + '_cond', 50]])) }), 0.35), bad = [], seats = {};
    for (const x of T.games.items) for (const id of SCREEN[x.v]) {
      const t = ARC.arcadeTable(S, withVars(base, { game_item: x.name, game_invite: true }), { game: id, mode: id === 'poker' ? 'play' : 'watch' }, 'k');
      if (!t || t.blocked) { bad.push([id, t && t.blocked]); continue; }
      const run = () => { if (t.kind === 'watch') return WATCH.playOut(id, t.seed, t.ps.map(WV.dress)).line; const g = ROOM.GAMES[id].make(t.seed, t.ps); let n = 0; while (!g.over && n++ < 5000) g.act(g.think()); return g.over ? g.line() : ''; };
      const a = run(); seats[id] = t.names.length; if (!a || a !== run() || /undefined|NaN/.test(a)) bad.push([id, a]);
    }
    return [!bad.length && seats.thief === T.games.play.table && seats.poker === T.games.play.table && seats.chess === 2 && seats.darts === 2 && Object.keys(seats).length === 9, J([bad, seats])];
  });
  check('놀이판 — [시설] 안의 [휴게실] 탭. 홈의 할 일이 그리로 가고, 새 판에서는 오락용품을 들이고 첫 장터 날이 지나야 보인다', () => {
    const tab = S.party.tabs.find((t) => t.id === 'play'), todo = S.party.home.todo.find((t) => t.tab === 'play'), s = hit({ it_cards: 1 }), scr = screen(D, s, 'play'), un = (vars) => look(D, withVars(s, vars), 'un_play');
    return [tab.under === 'works' && tab.panel === 'arcade' && !!todo && scr.includes('시설') && scr.includes('휴게실') && !!un({ seq_on: true }) && !un({ seq_on: true, it_cards: 0 }) && !un({ seq_on: true, time_epoch: s.vars.time_epoch - 3 * 1440 }) && !!un({ it_cards: 0 }) && S.arcade.result === 'game_result', J([tab.under, !!todo, un({ seq_on: true }), un({ seq_on: true, it_cards: 0 }), un({ seq_on: true, time_epoch: s.vars.time_epoch - 3 * 1440 }), un({ it_cards: 0 }), scr.slice(0, 160)])];
  });
}

require('./test-orders')({ S, SC, check, fresh, withVars, turn, look, screen, J });

/** 따로 돌린 시험을 모으고, ❗가 하나도 없을 때만 저장한다 */
async function finish() {
  if (PART != null) return;
  console.log('━━ 따로 돌린 긴 시험 ━━');
  (await Promise.all(parts)).forEach((lines, i) => {
    lines.forEach((l) => console.log(l));
    if (lines.length !== SLOW[i].length) { console.log(`  ❗ '${SLOW[i].join(' · ')}' 시험이 결과를 안 냈다 (${lines.length}줄)`); bad++; } else bad += lines.filter((l) => l.startsWith('  ❗')).length;
  });
  if (bad) { console.log(`\n❗ ${bad}건 — 저장하지 않는다`); process.exit(1); }
  if (process.env.TYCOON_ONLY) { console.log('\n시험 몇 개만 돌렸다 — 저장하지 않는다'); process.exit(0); }
  fs.writeFileSync(__P('바이오로이드-스키마.json'), JSON.stringify(S, null, 2) + '\n');
  console.log(`\n저장: 바이오로이드-스키마.json (${(fs.statSync(__P('바이오로이드-스키마.json')).size / 1024).toFixed(1)}KB) — ${READY.map((p) => p.name).join(' · ')}`);
  const waiting = PEOPLE.filter((p) => !READY.includes(p));
  if (waiting.length) console.log(`그림을 기다리는 사람: ${waiting.map((p) => p.name).join(' · ')}`);
}
finish();
