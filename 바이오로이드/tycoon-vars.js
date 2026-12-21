// 바이오로이드 타이쿤 — 스키마 생성기 겸 자체 시험
// 설계: docs/design-바이오로이드-타이쿤.md §6.4 · 계획: docs/plans/2026-12-22-바이오로이드-봇-스키마.md
//
//   node 바이오로이드/list-assets.js   → 에셋-이름.json (그림 폴더가 있는 이 PC에서만 — 그림을 다시 정리했을 때)
//   node 바이오로이드/tycoon-vars.js   → 바이오로이드-스키마.json (❗가 하나라도 있으면 쓰지 않는다)
//
// 숫자는 시스템, 묘사는 LLM — 생산·재고·돈은 🌙 하루 마감과 통신판매 버튼의 효과식만 움직인다.
const fs = require('fs');
const __P = (...p) => require('path').resolve(__dirname, ...p);
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC;
const { validateSchema } = SC.require('validate');
const assetsMod = SC.require('assets');
const engine = SC.require('engine');
const { seededRng } = SC.require('rng');

let bad = 0;
const ok = (name, cond, got = '') => {
  console.log(`  ${cond ? '✓' : '❗'} ${name}${got !== '' && got != null ? ' → ' + got : ''}`);
  if (!cond) bad++;
};
const J = (x) => JSON.stringify(x);

// ── 그림 이름 — list-assets.js가 뽑은 목록 (번호 붙은 파일 이름 그대로) ──
const NAMES = JSON.parse(fs.readFileSync(__P('에셋-이름.json'), 'utf8'));
const PREFIX = 'azki.nude.';
const baseOf = (n) => (assetsMod.variantOf(n)?.base ?? n);
// 팩 값 = 번호 뗀 이름에서 인물·의상 칸을 뗀 것. 장면은 단계까지 한 값(cowgirl.hard) — 행위마다 있는 단계가 달라서(§6.4)
const valuesOf = (list) => [...new Set(list.map(baseOf))].map((b) => b.slice(PREFIX.length));
const FACE_VALUES = valuesOf(NAMES.face);
const SCENE_VALUES = valuesOf(NAMES.scene);

// ═══ 스키마 ═══
const S = {
  simcore: '0.1',
  meta: { name: '바이오로이드 타이쿤' },
  vars: [],
};

// ═══ 에셋 팩 (작업 1) — 메인이 글 속에 태그를 쓴다. 메인 방식은 심코어가 이름을 고쳐 주지 않고 값 목록만 준다 ═══
// 그래서 장면 값은 행위와 단계를 한 값으로 묶었다 — 따로 고르게 하면 없는 조합(deep_kiss.cum)을 쓴다.
// 대체 값(fallback)은 보조 방식·검증용 — 칸이 통째로 비어 그림이 사라지는 일을 막는다.
S.assets = {
  by: 'main',
  packs: [
    {
      id: 'azki_face',
      source: '아즈키 감정 (심코어) — 바이오로이드/에셋-이름.json',
      sep: '.', format: '<img="{name}">',
      usage: '아즈키가 등장하거나 말할 때마다 그 대화문 앞에 1장 — 지금 표정으로. 못 고르겠으면 default.',
      slots: [
        { id: 'who', label: '인물', values: ['azki'] },
        { id: 'outfit', label: '의상', values: ['nude'], fallback: 'nude' },
        { id: 'emotion', label: '표정', values: FACE_VALUES, fallback: 'default' },
      ],
    },
    {
      id: 'azki_scene',
      source: '아즈키 NSFW (심코어) — 바이오로이드/에셋-이름.json',
      sep: '.', format: '<img="{name}">',
      // §7 쓰임새 — 생산 품목마다 맞는 그림. 200자 안(검증)
      usage: '생산·관계 장면이면 표정 대신 그 행위 1장. 생산: 우유 hand_milking·nipples_*, 꿀 female_ejaculation·masturbation, '
        + '식수 pee, 연료 bowel_movements, 술 alcohol. 단계(normal·hard·cum)는 장면 강도대로.',
      slots: [
        { id: 'who', label: '인물', values: ['azki'] },
        { id: 'outfit', label: '의상', values: ['nude'], fallback: 'nude' },
        { id: 'act', label: '행위', values: SCENE_VALUES, fallback: 'pillow_talking' },
      ],
    },
  ],
};

// ═══ 시간 · 일정 · 변수 · 🌙 하루 마감 (작업 2) ═══
const JOBS = ['우유', '꿀', '술', '식수', '연료', '밭일', '휴식'];
const DAY_VAR = { 월: 'job_mon', 화: 'job_tue', 수: 'job_wed', 목: 'job_thu', 금: 'job_fri', 토: 'job_sat' };
const PLAN = { 월: '우유', 화: '꿀', 수: '우유', 목: '연료', 금: '밭일', 토: '휴식' };   // 기본 계획
// 장소 ↔ 배경 그림 이름(bg.<장소>.<시간>.<날씨>) — VN 배경 고르기가 읽을 자리 (§6.4 VN과 맞물림)
const LOCATION_BG = {
  '배양조 구역': 'tanks', '정제 설비': 'refinery', '생산실': 'production', '보일러실': 'boiler', '창고': 'warehouse',
  '관리 사무실': 'office', '숙소': 'quarters', '부엌': 'kitchen', '밭': 'farm', '닭장': 'coop', '차고': 'garage',
  '하역장': 'dock', '진입로': 'road', '밀브룩': 'millbrook',
};
const WEATHER_BG = { 맑음: 'clear', 흐림: 'cloudy', 비: 'rain', 눈: 'snow' };
// 생산 품목 — 변수 · 기준량(하루, 컨디션 100·기본 식단) · 식단 배율 파생 · 통신판매 값(cr)
const GOODS = {
  우유: { v: 'milk', base: 14, dm: 'dm_milk', price: 9 },
  꿀: { v: 'honey', base: 6, dm: 'dm_honey', price: 22 },
  술: { v: 'liquor', base: 3, dm: 'dm_liquor', price: 50 },
  식수: { v: 'water', base: 16, dm: 'dm_water', price: 2 },
  연료: { v: 'fuel', base: 8, dm: 'dm_fuel', price: 12 },
};

S.time = { start: '2187-04-02 07:00', advance: 'explicit', calendar: 'gregorian' };

const int = (id, label, init, min, max, extra = {}) => ({ id, label, type: 'int', init, min, max, ...extra });
const enm = (id, label, values, init, extra = {}) => ({ id, label, type: 'enum', enum: values, init, ...extra });
S.vars = [
  ...Object.entries(DAY_VAR).map(([d, id]) => enm(id, `${d}요일 일`, JOBS, PLAN[d])),
  int('milk', '우유', 0, 0, 9999, { format: '{v}병' }),
  int('honey', '꿀', 0, 0, 9999, { format: '{v}병' }),
  int('liquor', '술', 0, 0, 9999, { format: '{v}병' }),
  int('water', '식수', 20, 0, 9999, { format: '{v}L' }),
  int('fuel', '연료', 12, 0, 9999, { format: '{v}kg' }),
  int('feed', '사료', 16, 0, 9999, { format: '{v}포대' }),
  int('condition', '컨디션', 70, 0, 100),
  int('satiety', '포만', 70, 0, 100),
  int('intimacy', '친밀도', 10, 0, 100),
  int('power', '전력', 60, 0, 100, { format: '{v}%' }),
  // 100이면 수확 — 하루 마감 안에서 넘친 몫을 다음 철로 넘기려고 max를 넉넉히(100이면 수확 전에 잘린다)
  int('field', '밭 생장', 0, 0, 200, { format: '{v}%' }),
  int('upg_tank', '배양조 개량', 0, 0, 3),
  int('upg_boiler', '보일러 개량', 0, 0, 2),
  int('upg_field', '관개 설비', 0, 0, 2),
  int('credits', '소지금', 600, 0, 9999999, { format: '{v}cr' }),
  int('debt', '빚', 30000, 0, 9999999, { format: '{v}cr' }),
  { id: 'interest_paid', label: '이번 주 이자 냄', type: 'bool', init: false },
  int('late', '연체', 0, 0, 99, { format: '{v}회' }),
  int('qsum', '품질 누계', 0, 0, 999),
  int('qdays', '생산일 수', 0, 0, 7),
  enm('diet', '식단', ['기본', '단백', '당분', '수분', '섬유'], '기본'),
  enm('location', '장소', Object.keys(LOCATION_BG), '숙소'),
  enm('weather', '날씨', Object.keys(WEATHER_BG), '맑음'),
  int('wx_roll', '날씨 굴림', 0, 0, 100),
  enm('difficulty', '난이도', ['평화', '보통', '위험'], '보통'),
  int('skip_min', '흐른 분', 0, 0, 1440),
];

const dmExpr = (match) => `diet == "${match}" ? 1.5 : (diet == "기본" ? 1 : 0.8)`;
S.derived = [
  { id: 'week', label: '주차', expr: 'floor(elapsed / 7) + 1', format: '{v}주차' },
  { id: 'job_label', label: '오늘 일', expr: 'today_job == "" ? "🧾 정산날" : today_job' },
  { id: 'is_prod', label: '생산일', expr: Object.keys(GOODS).map((j) => `today_job == "${j}"`).join(' or ') },
  { id: 'interest', label: '이번 주 이자', expr: 'round(debt * (difficulty == "평화" ? 0.004 : (difficulty == "위험" ? 0.009 : 0.0065)))', format: '{v}cr' },
  { id: 'fuel_need', label: '하루 연료', expr: 'max(1, 2 - upg_boiler + (difficulty == "위험" ? 1 : (difficulty == "평화" ? -1 : 0)))', format: '{v}kg' },
  { id: 'pm', label: '생산 배율', expr: '(0.4 + 0.6 * condition / 100) * (satiety < 30 ? 0.6 : 1) * (1 + 0.15 * upg_tank)' },
  { id: 'dm_milk', label: '우유 식단 배율', expr: dmExpr('단백') },
  { id: 'dm_honey', label: '꿀 식단 배율', expr: dmExpr('당분') },
  { id: 'dm_liquor', label: '술 식단 배율', expr: dmExpr('당분') },
  { id: 'dm_water', label: '식수 식단 배율', expr: dmExpr('수분') },
  { id: 'dm_fuel', label: '연료 식단 배율', expr: dmExpr('섬유') },
  { id: 'grade', label: '이번 주 등급', expr: 'qdays == 0 ? "B" : (qsum / qdays >= 75 ? "A" : (qsum / qdays >= 50 ? "B" : "C"))' },
  { id: 'gmul', label: '등급 배율', expr: 'grade == "A" ? 1.2 : (grade == "C" ? 0.8 : 1)' },
  { id: 'tank_temp', label: '탱크 온도', expr: '8 + round(power * 0.12)', format: '{v}°C' },
];

S.schedule = {
  label: '이번 주 일정', icon: '📅',
  days: DAY_VAR,
  settleDay: '일',
  fastForward: {
    label: '빨리 가기',
    days: ['월', '화', '수', '목', '금'],
    confirm: '이번 주 남은 날을 건너뜁니다 — 다음 입력에 일요일 아침까지 날마다 계획대로 정산해요.',
    stopWhen: 'fuel < fuel_need or feed < 2 or condition < 25 or satiety < 20',
  },
};

// 내일 날씨 — 계절별 굴림, 눈은 겨울만
const WEATHER_EXPR = 'season == "겨울" ? (wx_roll <= 35 ? "맑음" : (wx_roll <= 60 ? "흐림" : (wx_roll <= 85 ? "눈" : "비")))'
  + ' : (season == "여름" ? (wx_roll <= 60 ? "맑음" : (wx_roll <= 75 ? "흐림" : "비")) : (wx_roll <= 55 ? "맑음" : (wx_roll <= 80 ? "흐림" : "비")))';
const SUN = 'weekday == "일"';
const SLEEP = {
  id: 'sleep', label: '🌙 하루 마감', mode: 'oneshot', dayClose: true,
  inject: '[하루 마감] 그날 일을 마치고 잠들었다 — 하루치 생산·소비는 시스템이 정산했다. 이튿날 아침 장면으로 이어 쓴다.',
  effects: [
    // 1. 생산 — 오늘 일이 품목이면 기준량 × 식단 배율 × 생산 배율. 생산일이면 그날 컨디션을 품질 누계에
    { set: 'qsum', expr: 'qsum + (is_prod ? condition : 0)' },
    { set: 'qdays', expr: 'qdays + (is_prod ? 1 : 0)' },
    ...Object.entries(GOODS).map(([job, g]) => ({ set: g.v, expr: `${g.v} + (today_job == "${job}" ? round(${g.base} * ${g.dm} * pm) : 0)` })),
    // 2. 밭일 — 식수 3 이상이면 제대로 자란다. 100이 차면 수확(사료)
    { set: 'field', expr: 'field + (today_job == "밭일" ? round(25 * (water >= 3 ? 1 : 0.5) * (1 + 0.25 * upg_field)) : 0)' },
    { set: 'water', expr: 'today_job == "밭일" ? max(water - 3, 0) : water' },
    { set: 'feed', expr: 'feed + (field >= 100 ? 14 : 0)' },
    { set: 'field', expr: 'field >= 100 ? field - 100 : field' },
    // 3. 먹기 — 사료 2포대. 일한 날은 더 고프다
    { set: 'satiety', expr: 'clamp(satiety + (feed >= 2 ? 20 : -35) - ((is_prod or today_job == "밭일") ? 10 : 0), 0, 100)' },
    { set: 'feed', expr: 'max(feed - 2, 0)' },
    // 4. 난방 — 하루 연료가 있으면 전력이 오르고, 없으면 떨어진다
    { set: 'power', expr: 'fuel >= fuel_need ? min(100, power + 15) : max(0, power - 30)' },
    { set: 'fuel', expr: 'max(fuel - fuel_need, 0)' },
    // 5. 컨디션 — 일·휴식, 추위·배고픔·목마름 (전력·포만은 방금 값, 식수는 마시기 전 값)
    { set: 'condition', expr: 'clamp(condition + (today_job == "술" ? -10 : (is_prod ? -6 : (today_job == "밭일" ? -8 : (today_job == "휴식" ? 15 : 5))))'
      + ' + (power < 40 ? -10 : 0) + (satiety < 30 ? -10 : 0) + (water < 1 ? -10 : 0), 0, 100)' },
    // 6. 마시기
    { set: 'water', expr: 'max(water - 1, 0)' },
    // 7. 내일 날씨 → 이튿날 07:00 (잠은 skip_min — skip_day + 1은 시각을 보존해 아침이 안 된다)
    { set: 'wx_roll', expr: 'rand(1, 100)' },
    { set: 'weather', expr: WEATHER_EXPR },
    { set: 'skip_min', expr: 'skip_min + ((1859 - hour * 60 - minute) % 1440) + 1' },
    // 8. 일요일 밤 주간 마감 — 이자를 안 냈으면 연체 +1 · 빚에 얹는다(연체를 먼저 — 빚이 바뀌면 이자도 바뀐다)
    { set: 'late', expr: `(${SUN} and not interest_paid) ? late + 1 : late` },
    { set: 'debt', expr: `(${SUN} and not interest_paid) ? debt + interest : debt` },
    { set: 'interest_paid', expr: `${SUN} ? false : interest_paid` },
    { set: 'qsum', expr: `${SUN} ? 0 : qsum` },
    { set: 'qdays', expr: `${SUN} ? 0 : qdays` },
  ],
};
S.actions = [SLEEP];

// ═══ 턴 도우미 (작업 2부터) ═══
let turnNo = 0;
/** 새 판 — 설정 턴을 건너뛴 시작 상태에 값을 얹는다 */
function fresh(schema, vars = {}) {
  const st = engine.initState(schema);
  st.meta.setupDone = true;
  Object.assign(st.vars, vars);
  return st;
}
/** 한 턴 — 버튼 무장 · ⏩ 걸기 → 전송 → 응답(보조 변화 changes · 하루 넘김 신고 dayPassed) */
function turn(schema, st, { arm = [], ff = false, changes = {}, dayPassed = false } = {}) {
  let s = st;
  for (const id of arm) {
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
console.log('━━ 에셋 팩 ━━');
{
  const v = validateSchema(S);
  ok('검증 오류 0', v.errors.length === 0, v.errors.length ? J(v.errors.slice(0, 3)) : `경고 ${v.warnings.length}`);
  const nameSet = assetsMod.assetNameSet([...NAMES.face, ...NAMES.scene]);
  const pack = (id) => (S.assets?.packs || []).find((p) => p.id === id);
  const slotValues = (p, id) => (p?.slots || []).find((s) => s.id === id)?.values || [];
  // 조합은 엔진이 태그를 만드는 길(composeName) 그대로
  const faceNames = slotValues(pack('azki_face'), 'emotion')
    .map((e) => assetsMod.composeName(pack('azki_face'), { who: 'azki', outfit: 'nude', emotion: e }));
  const sceneNames = slotValues(pack('azki_scene'), 'act')
    .map((a) => assetsMod.composeName(pack('azki_scene'), { who: 'azki', outfit: 'nude', act: a }));
  const has = (n) => !!n && nameSet.has(n);
  ok('표정 팩 값 32개 전부 실존', faceNames.length === 32 && faceNames.every(has), `${faceNames.filter(has).length}/${faceNames.length}`);
  ok('장면 팩 값 73개 전부 실존', sceneNames.length === 73 && sceneNames.every(has), `${sceneNames.filter(has).length}/${sceneNames.length}`);
  const bases = new Set([...NAMES.face, ...NAMES.scene].map(baseOf));
  const combos = new Set([...faceNames, ...sceneNames]);
  const orphans = [...bases].filter((b) => !combos.has(b));
  ok('폴더 그림 이름이 다 어느 팩 값', bases.size === 105 && orphans.length === 0, orphans.length ? orphans.slice(0, 5).join(', ') : `${bases.size}개`);
  const vbad = assetsMod.variantGroups([...NAMES.face, ...NAMES.scene]).filter((g) => g.wider.length || g.shadowed);
  ok('번호 무리 경고 0 (자릿수·번호 없는 같은 이름)', vbad.length === 0, vbad.map((g) => g.base).slice(0, 5).join(', '));
}

/** 시험 한 줄 — fn은 [조건, 보여 줄 값]. 던지면 ❗ (빨강 단계에서 이름이 없어도 끝까지 돈다) */
function check(name, fn) {
  let r;
  try { r = fn(); } catch (e) { r = [false, '던짐: ' + e.message]; }
  ok(name, !!r[0], r[1]);
}
/** 사건 없는 사본 — 숫자 시험이 사건 날에 서지 않게(작업 4가 게이지를 넣어도 같은 숫자) */
function quiet() {
  const q = JSON.parse(J(S));
  if (q.rules) { delete q.rules.randomEvents; delete q.rules.events; }
  return q;
}
const look = (schema, st, k) => engine.makeLookup(schema, st.vars)(k);
const pick = (schema, st, ks) => Object.fromEntries(ks.map((k) => [k, look(schema, st, k)]));
const sleepDays = (schema, st, n) => { let s = st; for (let i = 0; i < n; i++) s = turn(schema, s, { arm: ['sleep'] }).state; return s; };
/** 기본 계획으로 🌙 여섯 번 굴린 첫 주 일요일 07:00 (작업 3이 쓴다) */
const week1Sunday = (schema = quiet()) => sleepDays(schema, fresh(schema), 6);
const WEEK_KEYS = ['milk', 'honey', 'liquor', 'water', 'fuel', 'feed', 'field', 'condition', 'satiety', 'power', 'qsum', 'qdays'];
// 손으로 구한 값 (§6.4 효과 순서): 월 우유 11 · 화 꿀 5 · 수 우유 10 · 목 연료 6 · 금 밭 +25 · 토 휴식
const WEEK1 = { milk: 21, honey: 5, liquor: 0, water: 11, fuel: 6, feed: 4, field: 25, condition: 53, satiety: 100, power: 100, qsum: 244, qdays: 4 };

console.log('━━ 시간 · 일정 · 🌙 하루 마감 ━━');
{
  const Q = quiet();
  const st0 = fresh(Q);
  check('시작 2187-04-02 07:00 · 월 · 1주차 · 오늘 일 우유', () => [
    look(Q, st0, 'date') === '2187-04-02' && look(Q, st0, 'clock') === '07:00' && look(Q, st0, 'weekday') === '월'
      && look(Q, st0, 'week') === 1 && look(Q, st0, 'today_job') === '우유',
    J(pick(Q, st0, ['date', 'clock', 'weekday', 'week', 'today_job']))]);
  check('월요일 🌙 → 우유 11 · 화 07:00', () => {
    const s = sleepDays(Q, fresh(Q), 1);
    return [s.vars.milk === 11 && look(Q, s, 'weekday') === '화' && look(Q, s, 'clock') === '07:00', J(pick(Q, s, ['milk', 'weekday', 'clock']))];
  });
  check('기본 계획 🌙 여섯 번 → 일 07:00 · 손으로 구한 숫자 · 등급 B', () => {
    const s = week1Sunday(Q);
    return [look(Q, s, 'weekday') === '일' && look(Q, s, 'clock') === '07:00' && J(pick(Q, s, WEEK_KEYS)) === J(WEEK1) && look(Q, s, 'grade') === 'B',
      J({ ...pick(Q, s, WEEK_KEYS), wd: look(Q, s, 'weekday'), clock: look(Q, s, 'clock'), grade: look(Q, s, 'grade') })];
  });
  check('월요일 ⏩ 한 번 → 일요일 아침 · 🌙 여섯 번과 같은 숫자 (검토 초점 2)', () => {
    const r = turn(Q, fresh(Q), { ff: true });
    return [J(r.state.meta.ffRan) === J({ days: 6, stop: 'settle', from: '월', to: '일' }) && J(pick(Q, r.state, WEEK_KEYS)) === J(WEEK1),
      J(r.state.meta.ffRan) + ' ' + J(pick(Q, r.state, WEEK_KEYS))];
  });
  const mon = (vars) => turn(Q, fresh(Q, vars), { arm: ['sleep'] }).state.vars;
  check('식단 단백 → 월 우유 17 · 당분 → 9 (검토 초점 5)', () => {
    const a = mon({ diet: '단백' }).milk, b = mon({ diet: '당분' }).milk;
    return [a === 17 && b === 9, `${a} · ${b}`];
  });
  check('월 술 → 술 2 · 컨디션 60', () => { const v = mon({ job_mon: '술' }); return [v.liquor === 2 && v.condition === 60, J({ liquor: v.liquor, condition: v.condition })]; });
  check('수확 — 밭 90에서 밭일 → 밭 15 · 사료 28', () => { const v = mon({ field: 90, job_mon: '밭일' }); return [v.field === 15 && v.feed === 28, J({ field: v.field, feed: v.feed })]; });
  check('추위 — 연료 0 · 전력 35 · 휴식 → 전력 5 · 컨디션 75', () => {
    const v = mon({ fuel: 0, power: 35, job_mon: '휴식' });
    return [v.power === 5 && v.condition === 75, J({ power: v.power, condition: v.condition })];
  });
  check('배고픔 — 사료 0 · 포만 30 · 우유 → 우유 11 · 포만 0 · 컨디션 54', () => {
    const v = mon({ feed: 0, satiety: 30 });
    return [v.milk === 11 && v.satiety === 0 && v.condition === 54, J({ milk: v.milk, satiety: v.satiety, condition: v.condition })];
  });
  check('보조 day_passed → 🌙 한 번과 같다 (우유 11 · 화 07:00)', () => {
    const r = turn(Q, fresh(Q), { dayPassed: true });
    return [r.state.vars.milk === 11 && look(Q, r.state, 'weekday') === '화' && look(Q, r.state, 'clock') === '07:00',
      J({ milk: r.state.vars.milk, wd: look(Q, r.state, 'weekday'), clock: look(Q, r.state, 'clock') })];
  });
}

if (bad) { console.log(`\n❗ ${bad}건 — 저장하지 않는다`); process.exit(1); }
fs.writeFileSync(__P('바이오로이드-스키마.json'), JSON.stringify(S, null, 2) + '\n');
console.log(`\n저장: 바이오로이드-스키마.json (${(fs.statSync(__P('바이오로이드-스키마.json')).size / 1024).toFixed(1)}KB)`);
