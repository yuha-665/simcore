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
      // 이름은 목록 값 그대로 — 단계 없이 적으면(nipples_*) 모델이 없는 이름을 써서 그림이 안 뜬다
      usage: '생산·관계 장면이면 표정 대신 그 행위 1장, 이름은 목록 그대로. 우유 hand_milking·nipples_tweaked.normal, '
        + '꿀 female_ejaculation·masturbation.cum, 식수 pee, 연료 bowel_movements, 술 alcohol. 끝말 normal·hard·cum은 강도.',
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
// 장소 · 날씨 ↔ 배경 그림 이름(bg.<장소>.<시간>.<날씨>)의 낱말 — 아래 S.vn.bg가 쓴다 (§6.4 VN과 맞물림)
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
  // 때 — 사람과 메인에겐 이것만 보인다. 분 단위 시계는 속에서 돌고 보조만 [지금]에서 본다.
  // 새벽은 없다 — 하루는 밤에서 멈추고 하루 마감이 이튿날 아침으로 넘긴다. 17·20시 경계는 VN 배경(S.vn.bg.times)과 같다
  { id: 'tod', label: '때', expr: 'hour < 5 ? "밤" : (hour < 11 ? "아침" : (hour < 14 ? "낮" : (hour < 17 ? "오후" : (hour < 20 ? "저녁" : "밤"))))' },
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
    // 그날 밤 모자랄 것(연료·사료·식수 — 추위·배고픔·목마름)과 바닥난 아즈키. 식수는 마시기 전에 1L 없으면 목마르다
    stopWhen: 'fuel < fuel_need or feed < 2 or water < 1 or condition < 25 or satiety < 20',
    // 급한 것 하나만 — 차례는 stopWhen과 같다
    stopLabel: '{fuel < fuel_need ? "연료가 모자란다" : (feed < 2 ? "사료가 모자란다" : (water < 1 ? "식수가 바닥났다" : (condition < 25 ? "아즈키가 지쳤다" : "아즈키가 굶주렸다")))}',
    // 날 줄에 보일 것 — 품질 누계·날씨 굴림 같은 장부용 변수는 뺀다
    report: ['milk', 'honey', 'liquor', 'water', 'fuel', 'feed', 'field', 'condition', 'satiety', 'power'],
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
    // 덮어쓴다 — 대리 정산(day_passed)은 보조가 같은 턴에 적은 분 뒤에 돌아서, 더하면 그 분만큼 07:00을 지나친다
    { set: 'wx_roll', expr: 'rand(1, 100)' },
    { set: 'weather', expr: WEATHER_EXPR },
    { set: 'skip_min', expr: '((1859 - hour * 60 - minute) % 1440) + 1' },
    // 8. 일요일 밤 주간 마감 — 이자를 안 냈으면 연체 +1 · 빚에 얹는다(연체를 먼저 — 빚이 바뀌면 이자도 바뀐다)
    { set: 'late', expr: `(${SUN} and not interest_paid and interest > 0) ? late + 1 : late` },
    { set: 'debt', expr: `(${SUN} and not interest_paid) ? debt + interest : debt` },
    { set: 'interest_paid', expr: `${SUN} ? false : interest_paid` },
    { set: 'qsum', expr: `${SUN} ? 0 : qsum` },
    { set: 'qdays', expr: `${SUN} ? 0 : qdays` },
    // 9. 잠은 숙소에서 — 안 옮기면 이튿날 아침 장면이 어제 있던 곳(하역장 등)의 배경으로 시작한다
    { set: 'location', expr: '"숙소"' },
  ],
};
S.actions = [SLEEP];

// ═══ 🏭 공장 패널 · 통신판매 (작업 3) — 일요일만 열린다. 버튼은 무장 → 다음 입력에 발동 ═══
// 처리 차례 = 배열 순서: 출하 → 이자 → 사료 → 원금 → 🌙. 같이 걸면 판 돈으로 이자부터 내고, 돈이 모자라면 뒤엣것이 취소된다.
// 버튼은 걸 때와 발동할 때 when을 두 번 본다 — 소지금이 이자보다 적으면 이자는 안 걸리니 출하를 먼저 보낸다.
// 순서를 바꾸면 SHOP_TPL의 안내 줄과 README도 같이.
const sellAll = (job, icon, obj) => {
  const g = GOODS[job];
  return {
    id: `sell_${g.v}`, label: `${icon} ${job} 출하`, mode: 'oneshot', when: `${SUN} and ${g.v} > 0`,
    inject: `[통신판매] ${obj} 전부 출하했다 — 값은 장부에 들어왔다.`,
    effects: [
      { set: 'credits', expr: `credits + round(${g.v} * ${g.price} * gmul)` },
      { set: g.v, expr: '0' },
    ],
  };
};
const SHOP_ACTIONS = [
  sellAll('우유', '🥛', '우유를'),
  sellAll('꿀', '🍯', '꿀을'),
  sellAll('술', '🍶', '술을'),
  {
    id: 'sell_water', label: '💧 식수 출하 (10L 남김)', mode: 'oneshot', when: `${SUN} and water > 10`,
    inject: '[통신판매] 식수를 10L만 남기고 출하했다 — 값은 장부에 들어왔다.',
    effects: [
      { set: 'credits', expr: `credits + round((water - 10) * ${GOODS.식수.price} * gmul)` },
      { set: 'water', expr: 'min(water, 10)' },
    ],
  },
  {
    id: 'sell_fuel', label: '🪵 연료 출하 (한 주 치 남김)', mode: 'oneshot', when: `${SUN} and fuel > fuel_need * 7`,
    inject: '[통신판매] 연료를 한 주 치만 남기고 출하했다 — 값은 장부에 들어왔다.',
    effects: [
      { set: 'credits', expr: `credits + round((fuel - fuel_need * 7) * ${GOODS.연료.price} * gmul)` },
      { set: 'fuel', expr: 'fuel_need * 7' },
    ],
  },
  {
    id: 'pay_interest', label: '💰 이자 납입', mode: 'oneshot', when: `${SUN} and not interest_paid and interest > 0 and credits >= interest`,
    inject: '[통신판매] 이번 주 이자를 냈다 — 영수증이 장부에 붙었다.',
    effects: [{ set: 'credits', expr: 'credits - interest' }, { set: 'interest_paid', expr: 'true' }],
  },
  {
    id: 'buy_feed', label: '🌾 사료 20포대 (160cr)', mode: 'oneshot', when: `${SUN} and credits >= 160`,
    inject: '[통신판매] 사료 20포대를 주문했다 — 통신판매 트럭이 내려놓고 갔다.',
    effects: [{ set: 'feed', expr: 'feed + 20' }, { set: 'credits', expr: 'credits - 160' }],
  },
  {
    id: 'pay_principal', label: '💳 원금 500 상환', mode: 'oneshot', when: `${SUN} and credits >= 500 and debt > 0`,
    inject: '[통신판매] 원금 500cr을 갚았다 — 다음 주 이자가 조금 준다.',
    // 소지금을 먼저(남은 빚을 읽는다) — 빚이 500보다 적으면 남은 만큼만
    effects: [{ set: 'credits', expr: 'credits - min(500, debt)' }, { set: 'debt', expr: 'debt - min(500, debt)' }],
  },
];
S.actions = [...SHOP_ACTIONS, SLEEP];

S.derived.push({ id: 'paid_label', label: '이자 납입', expr: 'interest_paid ? "납입 ✓" : (interest > 0 ? "미납 — 일요일 통신판매에서" : "빚 없음")' });

// 자리표시자는 식 값 그대로 들어간다(변수 format 안 탐) — 단위를 여기 쓴다
const STORE_TPL = [
  '<div><b>📦 창고</b> — {date} ({weekday})</div>',
  '<div>우유 {milk}병 · 꿀 {honey}병 · 술 {liquor}병</div>',
  '<div>식수 {water}L — 하루 마시기 1L, 밭일 날 3L 더</div>',
  '<div>연료 {fuel}kg — 하루 {fuel_need}kg, 한 주 {fuel_need * 7}kg (탱크 {tank_temp}°C · 전력 {power}%)</div>',
  '<div>사료 {feed}포대 — 하루 2포대 (포만 {satiety})</div>',
  '<div>밭 {field}% — 100%면 수확(사료 14포대)</div>',
].join('');
const LEDGER_TPL = [
  '<div><b>📒 장부</b> — {week}주차</div>',
  '<div>소지금 {credits}cr · 빚 {debt}cr</div>',
  '<div>이번 주 이자 {interest}cr — {paid_label}</div>',
  '<div>연체 {late}회 · 이번 주 등급 {grade} (생산일 컨디션 평균 — A ×1.2 · B ×1 · C ×0.8)</div>',
].join('');
const SHOP_TPL = [
  '<div><b>🏪 통신판매</b> — 일요일에만 트럭이 온다 · 오늘 {weekday}</div>',
  `<div>값(cr): 우유 ${GOODS.우유.price} · 꿀 ${GOODS.꿀.price} · 술 ${GOODS.술.price} · 식수 ${GOODS.식수.price} · 연료 ${GOODS.연료.price} — 등급 {grade} ×{gmul}</div>`,
  '<div>식수는 10L, 연료는 한 주 치({fuel_need * 7}kg)를 남기고 판다 · 소지금 {credits}cr · 이번 주 이자 {interest}cr ({paid_label})</div>',
  '<div>같이 걸면 출하 → 이자 → 사료 → 원금 차례 — 돈이 모자라면 뒤엣것이 취소된다 · 개량은 누르는 즉시 값이 빠진다</div>',
].join('');
S.party = {
  label: '공장', icon: '🏭',
  empty: '기본',
  points: 'credits',
  tabs: [
    {
      id: 'diet', label: '🍳 식단',
      note: '맞는 품목 ×1.5 — 단백 → 우유 · 당분 → 꿀·술 · 수분 → 식수 · 섬유 → 연료. 다른 품목은 ×0.8, 비우면 기본(모두 ×1). 다음 하루 마감부터.',
      slots: [{ var: 'diet', label: '이번 주 식단' }],
    },
    { id: 'store', label: '📦 창고', template: STORE_TPL },
    { id: 'ledger', label: '📒 장부', template: LEDGER_TPL },
    {
      id: 'shop', label: '🏪 통신판매',
      actions: SHOP_ACTIONS.map((a) => a.id),
      items: [
        { var: 'upg_tank', max: 3, cost: '600 * (upg_tank + 1)', requires: SUN },
        // 하루 연료는 1kg 아래로 안 내려간다 — 평화는 처음부터, 보통은 1단 뒤에 더 줄일 데가 없다
        { var: 'upg_boiler', max: 2, cost: '500 * (upg_boiler + 1)', requires: `${SUN} and fuel_need > 1`,
          requiresLabel: '일요일에만 — 하루 연료가 이미 1kg이면 더 줄일 수 없다' },
        { var: 'upg_field', max: 2, cost: '400 * (upg_field + 1)', requires: SUN },
      ],
      template: SHOP_TPL,
    },
  ],
};

// ═══ 사건 · 난이도 (작업 4) ═══
// 게이지 — 작중 시간으로 찬다(채팅 속도가 빈도를 정하지 않게). 하루 15면 평균 일주일에 한 번꼴, 터진 뒤 이틀은 안 찬다.
// ⏩는 사건 날을 미리 보고 그 아침에서 선다. 통지 글엔 숫자를 쓰지 않는다 — 숫자는 효과가, 묘사는 모델이.
const EVENTS = [
  {
    id: 'boiler_heat', weight: 3, when: 'fuel >= 3',
    omen: '보일러실에서 가끔 쇳소리가 난다.',
    notify: '보일러 압력계 바늘이 빨간 칸을 넘었다 — 밤새 연료를 평소보다 많이 먹었고, 배관이 한동안 덜 따뜻했다.',
    effects: [{ set: 'fuel', expr: 'max(fuel - 3, 0)' }, { set: 'power', expr: 'max(power - 10, 0)' }],
  },
  {
    id: 'blackout', weight: 2,
    omen: '형광등이 평소보다 자주 깜빡인다.',
    notify: '배전반 차단기가 내려가 있었다 — 탱크 순환 펌프가 한동안 멈춰 있었다.',
    effects: [{ set: 'power', expr: 'max(power - 25, 0)' }],
  },
  {
    id: 'storm', weight: 2, when: 'season != "겨울"',
    omen: '서쪽 하늘이 낮게 깔리고 바람이 눅눅하다.',
    notify: '밤새 폭우가 쏟아져 밭고랑이 패였다.',
    effects: [{ set: 'field', expr: 'max(field - 15, 0)' }, { set: 'weather', expr: '"비"' }],
  },
  {
    id: 'sunshine', weight: 2, when: 'season == "봄" or season == "여름"',
    notify: '볕 좋은 날이 이어져 밭 작물이 쑥 자랐다.',
    effects: [{ set: 'field', expr: 'min(field + 15, 100)' }],
  },
  {
    id: 'tank_alert', weight: 2,
    omen: '배양조 모니터의 그래프가 가끔 튄다.',
    notify: '배양조 모니터에 이상 신호가 떴다 — 아즈키가 하루 종일 기운이 없었다.',
    effects: [{ set: 'condition', expr: 'max(condition - 12, 0)' }],
  },
  {
    id: 'merchant', weight: 2, when: 'liquor >= 2',
    notify: '밀브룩 잡화점의 브램 머서가 들러, 술을 웃돈을 얹어 전부 사 갔다.',
    effects: [{ set: 'credits', expr: 'credits + liquor * 60' }, { set: 'liquor', expr: '0' }],
  },
  {
    id: 'coop_news', weight: 3,
    notify: '섹터 7 협동조합 소식지가 우편함에 꽂혀 있었다 — 밀브룩과 이웃 농가의 소식이 실렸다.',
    effects: [],
  },
  {
    id: 'azki_gift', weight: 1, when: 'intimacy >= 30',
    notify: '아즈키가 밭 가장자리에서 꺾어 온 들꽃을 관리 사무실 책상에 놓아 두었다.',
    effects: [{ set: 'intimacy', expr: 'min(intimacy + 3, 100)' }],
  },
];
S.rules = {
  randomEvents: {
    gauge: { perDay: 'difficulty == "평화" ? 12 : (difficulty == "위험" ? 19 : 15)', jitter: 0.5, cooldown: 2 },
    table: EVENTS,
  },
  events: [
    {
      id: 'foreclosure_warn', when: 'late >= 2', once: true, effects: [],
      notify: '중앙신용청에서 압류 경고장이 날아왔다 — 연체가 이어지면 설비를 차압할 수 있다는 내용이다.',
    },
    {
      id: 'debt_clear', when: 'debt <= 0', once: true, effects: [],
      notify: '중앙신용청에서 완납 증명서가 왔다 — 정제소의 빚이 모두 청산됐다.',
    },
  ],
};
// 난이도 = 문턱을 민다(이율·하루 연료·사건 속도) — 사건을 켜고 끄지 않는다. 값만 쓸 수 있다(식 불가)
S.setup = {
  presets: [
    { id: 'peace', label: '🌱 평화 — 이자 낮고 연료 덜 먹음', set: { difficulty: '평화', credits: 900 } },
    { id: 'normal', label: '⚖️ 보통', set: {} },
    { id: 'hard', label: '🔥 위험 — 이자 높고 연료 더 먹음', set: { difficulty: '위험', credits: 400 } },
  ],
};

// ═══ 상태창 · 현황 · 지시문 · 보조 (작업 5) ═══
// 상태창은 화면용, 메인이 값을 받는 통로는 promptState.template뿐(금지 #9). 템플릿 자리표시자는 식 값 그대로라 단위를 직접 쓴다.
S.statusUI = {
  mode: 'auto',
  layout: 'tabs',
  groups: [
    {
      label: '오늘',
      items: [{ var: 'date' }, { var: 'weekday', label: '요일' }, { var: 'tod' }, { var: 'week' }, { var: 'job_label' },
        { var: 'diet' }, { var: 'location' }, { var: 'weather' }],
    },
    {
      label: '아즈키',
      items: [{ var: 'condition', bar: { max: 100 } }, { var: 'satiety', bar: { max: 100 } }, { var: 'intimacy', bar: { max: 100 } }],
    },
    {
      label: '창고',
      items: [{ var: 'milk' }, { var: 'honey' }, { var: 'liquor' }, { var: 'water' }, { var: 'fuel' }, { var: 'feed' }],
    },
    {
      label: '공장',
      items: [{ var: 'power', bar: { max: 100 } }, { var: 'tank_temp' }, { var: 'field', bar: { max: 100 } }],
    },
    {
      label: '장부',
      items: [{ var: 'credits' }, { var: 'debt' }, { var: 'interest' }, { var: 'paid_label' }, { var: 'late' }, { var: 'grade' }],
    },
  ],
};
S.promptState = {
  template: [
    '[현황] {date}({weekday}) {tod} · {week}주차 · 장소 {location} · 날씨 {weather}',
    '오늘 일: {job_label} · 식단: {diet}',
    '아즈키: 컨디션 {condition} · 포만 {satiety} · 친밀도 {intimacy}',
    '창고: 우유 {milk}병 · 꿀 {honey}병 · 술 {liquor}병 · 식수 {water}L · 연료 {fuel}kg · 사료 {feed}포대',
    '공장: 전력 {power}% · 탱크 {tank_temp}°C · 밭 {field}%',
    '장부: 소지금 {credits}cr · 빚 {debt}cr · 이번 주 이자 {interest}cr({paid_label}) · 연체 {late}회 · 이번 주 배치 등급 {grade}',
  ].join('\n'),
  systemGuide: [
    '[결] 담백한 시골 공장 경영 — 청구서·사료·전기세·배치 등급·상환일처럼 손에 잡히는 것을 쓴다. SF 스펙터클과 멜로는 뺀다.',
    '[숫자] 생산량·재고·돈은 시스템이 정한다 — 현황의 숫자를 그대로 쓰고 지어내지 마라.',
    '[장면] 지금 이 자리에서 벌어지는 일을 끝까지 그리고 거기서 멈춰라. 하루나 장면을 넘길지는 유저가 정한다. 밤이 깊어도 현황이 밤이면 아직 그날 밤이다.',
  ].join('\n'),
};
// 보조는 기록자 — 서사가 정하는 것만(장소·친밀도·하루 안의 시간). 하루 넘김은 day_passed(🌙 대리 정산)가 자동으로 붙는다
S.updater = {
  allow: [
    { id: 'skip_min', maxGain: 720 },
    { id: 'location' },
    { id: 'intimacy', maxGain: 3, maxLoss: 5 },
  ],
};
const DESC = {
  skip_min: '이번 응답에서 흐른 시간(분) — 대화 몇 분, 일 한두 시간. 자정을 넘겨도 깨어 있으면 아직 그날 밤이다. 잠들어 이튿날이 되거나 밤을 새워 날이 밝으면 여기 적지 말고 day_passed로.',
  location: '장면이 다른 곳으로 옮겨 가면 바꾼다 — 목록의 이름 그대로. 옮기지 않았으면 적지 마라.',
  intimacy: '매니저와 아즈키의 친밀도 — 다정한 대화·돌봄·관계 장면이면 +1~3, 무시·거친 대우면 −1~5. 변화가 없으면 적지 마라.',
};
for (const v of S.vars) if (DESC[v.id]) v.desc = DESC[v.id];

// ═══ 🎬 VN 무대 (v1.29.0) — 그림은 무대로, 글은 대사창으로. 배경은 장소·시각·날씨로 심코어가 고른다 ═══
// 칸 크기·배치는 플러그인 기본값(무대 60% · 기둥 오른쪽) — 화면을 보고 바꾼다. 한 장짜리 실내는 bg.boiler.day.clear → bg.boiler로 떼어 찾는다.
S.vn = {
  on: true,
  bg: {
    pattern: 'bg.{place}.{time}.{weather}',
    placeVar: 'location',
    places: LOCATION_BG,
    times: [
      // 새벽 그림은 숙소 맑은 날 한 장뿐 — 날마다 07:00에 깨므로 7시대까지 쓴다. 비·눈 오는 아침은 날씨가 보이는 그림으로
      { word: 'dawn', when: 'location == "숙소" and hour >= 5 and hour < 8 and (weather == "맑음" or weather == "흐림")' },
      { word: 'day', when: 'hour >= 6 and hour < 17' },
      { word: 'evening', when: 'hour >= 17 and hour < 20' },
      { word: 'night', when: 'true' },
    ],
    weatherVar: 'weather',
    weather: WEATHER_BG,
  },
};

// ── VN 배경 그림 이름 — 그림 폴더가 없는 PC에서도 시험하게 표로 짓는다(VN무대시험/README.md "배경 그림 넣기"의 표) ──
const BG_FULL = ['dock', 'farm', 'millbrook', 'office', 'quarters', 'refinery', 'road', 'tanks'];   // 시간 셋 × 날씨 넷
const BG_ONE = ['boiler', 'coop', 'garage', 'kitchen', 'production', 'warehouse'];                    // 실내 한 장짜리
const BG_NAMES = [
  ...BG_FULL.flatMap((p) => ['day', 'evening', 'night'].flatMap((t) => Object.values(WEATHER_BG).map((w) => `bg.${p}.${t}.${w}`))),
  'bg.quarters.dawn',
  ...BG_ONE.map((p) => `bg.${p}`),
].sort();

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
/** 첫 주 일요일 상태에 값을 얹는다 — 사건 시험용(사건 없는 사본으로 굴려 일요일에 닿은 뒤 진짜 스키마로 이어 간다) */
const withSunday = (vars) => { const s = week1Sunday(); Object.assign(s.vars, vars); return s; };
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
  // 대리 정산은 보조 변화(분) 뒤에 돈다 — 보조가 같은 턴에 적은 분이 07:00 위에 얹히면 안 된다 (최종 검토 중요 2)
  check('보조가 분과 day_passed를 같이 보내도 이튿날 07:00 (월 18:00 + 120분 신고)', () => {
    const s1 = turn(Q, fresh(Q), { changes: { skip_min: 660 } }).state;
    const s2 = turn(Q, s1, { changes: { skip_min: 120 }, dayPassed: true }).state;
    return [look(Q, s1, 'clock') === '18:00' && look(Q, s2, 'weekday') === '화' && look(Q, s2, 'clock') === '07:00' && s2.vars.milk === 11,
      J({ s1: look(Q, s1, 'clock'), wd: look(Q, s2, 'weekday'), clock: look(Q, s2, 'clock'), milk: s2.vars.milk })];
  });
}

console.log('━━ 🏭 공장 패널 · 통신판매 · 주간 마감 ━━');
{
  const Q = quiet();
  const party = SC.require('party');
  const { renderPanelTemplate } = SC.require('render');
  const sun0 = week1Sunday(Q);
  const withVars = (st, vars) => { const s = JSON.parse(J(st)); Object.assign(s.vars, vars); return s; };
  check('통신판매 버튼은 일요일에만 걸린다 (월 잠김 · 일 걸림)', () => {
    const mon = engine.toggleAction(Q, fresh(Q, { milk: 10 }), 'sell_milk');
    const sun = engine.toggleAction(Q, sun0, 'sell_milk');
    return [!mon.armed && sun.armed === true, `월: ${mon.blocked || '걸림'} · 일: ${sun.armed ? '걸림' : sun.blocked}`];
  });
  let bought = null;
  check('첫 주 일요일 — 우유·꿀 출하 + 이자 + 사료 → 소지금 544 (600 + 189 + 110 − 195 − 160)', () => {
    bought = turn(Q, sun0, { arm: ['sell_milk', 'sell_honey', 'pay_interest', 'buy_feed'] }).state;
    const got = pick(Q, bought, ['credits', 'milk', 'honey', 'feed', 'interest_paid']);
    return [J(got) === J({ credits: 544, milk: 0, honey: 0, feed: 24, interest_paid: true }), J(got)];
  });
  check('이어서 일요일 🌙 → 월 07:00 · 2주차 · 연체 0 · 납입 표시·품질 누계 비움 (검토 초점 1)', () => {
    const s = turn(Q, bought, { arm: ['sleep'] }).state;
    const got = pick(Q, s, ['weekday', 'clock', 'week', 'late', 'debt', 'interest_paid', 'qsum', 'qdays', 'condition', 'feed', 'fuel']);
    return [J(got) === J({ weekday: '월', clock: '07:00', week: 2, late: 0, debt: 30000, interest_paid: false, qsum: 0, qdays: 0, condition: 58, feed: 22, fuel: 4 }), J(got)];
  });
  // 버튼은 배열 순서로 발동하고 발동할 때 when을 다시 본다 — 돈이 둘 다는 안 되는 주에 이자가 사료에 밀려 취소되면 안 된다 (최종 검토 중요 1)
  check('같이 건 사료·이자 — 이자가 먼저 (소지금 300 → 이자 내고 사료는 취소 · 연체 0)', () => {
    const s = turn(Q, withVars(sun0, { credits: 300 }), { arm: ['buy_feed', 'pay_interest', 'sleep'] }).state;
    const got = pick(Q, s, ['credits', 'feed', 'late', 'debt']);
    return [J(got) === J({ credits: 105, feed: 2, late: 0, debt: 30000 }), J(got)];
  });
  check('이자를 안 내고 일요일 🌙 → 연체 1 · 빚 30195 · 다음 이자 196 (한 번만)', () => {
    const s = turn(Q, sun0, { arm: ['sleep'] }).state;
    const got = pick(Q, s, ['late', 'debt', 'interest']);
    return [J(got) === J({ late: 1, debt: 30195, interest: 196 }), J(got)];
  });
  check('등급 A(평균 80) — 우유 10병 → 108cr', () => {
    const s = turn(Q, withVars(sun0, { qsum: 320, qdays: 4, milk: 10, credits: 0 }), { arm: ['sell_milk'] }).state;
    return [s.vars.credits === 108 && look(Q, s, 'grade') === 'A', J({ credits: s.vars.credits, grade: look(Q, s, 'grade') })];
  });
  check('식수는 10L · 연료는 한 주 치(14kg) 남기고 출하 → 30cr + 72cr', () => {
    const s = turn(Q, withVars(sun0, { water: 25, fuel: 20, credits: 0 }), { arm: ['sell_water', 'sell_fuel'] }).state;
    const got = pick(Q, s, ['credits', 'water', 'fuel']);
    return [J(got) === J({ credits: 102, water: 10, fuel: 14 }), J(got)];
  });
  check('원금 500 상환 → 소지금 100 · 빚 29500 · 이자 192', () => {
    const s = turn(Q, sun0, { arm: ['pay_principal'] }).state;
    const got = pick(Q, s, ['credits', 'debt', 'interest']);
    return [J(got) === J({ credits: 100, debt: 29500, interest: 192 }), J(got)];
  });
  check('개량 — 일요일 배양조 1단계 → 소지금 0 · 생산 배율 0.82 → 0.943 / 월요일엔 막힘', () => {
    const base = withVars(sun0, { credits: 600, condition: 70, satiety: 70 });
    const r = party.applyUpgrade(Q, base, 'upg_tank');
    const s = r.ok ? withVars(base, r.changes) : base;
    const pm = look(Q, s, 'pm');
    const mon = party.applyUpgrade(Q, fresh(Q, { credits: 600 }), 'upg_tank');
    return [r.ok && s.vars.credits === 0 && s.vars.upg_tank === 1 && Math.abs(pm - 0.943) < 1e-9 && !mon.ok,
      J({ ok: r.ok, changes: r.changes, pm, mon: mon.reason || mon.ok })];
  });
  // 하루 연료는 1kg 아래로 안 내려간다 — 이미 1kg인 난이도·단계에서 돈만 받고 아무것도 안 바뀌는 개량을 팔지 않는다 (최종 검토 중요 4)
  check('보일러 개량 — 하루 연료가 이미 1kg이면 막힘 (평화 0단 · 보통 1단) / 보통 0단 · 위험 1단은 산다', () => {
    const buy = (vars) => party.applyUpgrade(Q, withVars(sun0, { credits: 5000, ...vars }), 'upg_boiler').ok;
    const got = [buy({ difficulty: '평화' }), buy({ upg_boiler: 1 }), buy({}), buy({ difficulty: '위험', upg_boiler: 1 })];
    return [J(got) === J([false, false, true, true]), J(got)];
  });
  check('식단 칸 — 단백 고르기 · 비우면 기본 (검토 초점 5)', () => {
    const a = party.applyPartyPick(Q, fresh(Q), 'diet', '단백');
    const s = withVars(fresh(Q), a.changes || {});
    const b = party.applyPartyPick(Q, s, 'diet', '기본');
    const s2 = withVars(s, b.changes || {});
    return [a.ok && s.vars.diet === '단백' && b.ok && s2.vars.diet === '기본', J({ a, b })];
  });
  check('대장 템플릿 셋(창고·장부·통신판매) 렌더 — 미치환 0', () => {
    const tabs = (Q.party?.tabs || []).filter((t) => t.template);
    const left = tabs.flatMap((t) => (String(renderPanelTemplate(Q, sun0, t.template)).match(/\{[a-z_]+\}/g) || []).map((m) => `${t.id}:${m}`));
    return [tabs.length === 3 && left.length === 0, left.join(' ') || `${tabs.length}장`];
  });
  // 템플릿 자리표시자는 식 값 그대로다(변수 format은 자동 상태창 그룹에서만 붙는다) — 단위는 템플릿에 직접 쓴다
  check('대장 템플릿에 단위가 붙는다 (1주차 · 600cr · 12kg · 15°C)', () => {
    const text = (id) => String(renderPanelTemplate(Q, fresh(Q), Q.party.tabs.find((t) => t.id === id).template)).replace(/<[^>]+>/g, ' ');
    const ledger = text('ledger'), store = text('store');
    const need = [[ledger, '1주차'], [ledger, '소지금 600cr'], [ledger, '빚 30000cr'], [store, '연료 12kg'], [store, '탱크 15°C']];
    const miss = need.filter(([t, w]) => !t.includes(w)).map(([, w]) => w);
    return [miss.length === 0, miss.length ? '없음: ' + miss.join(', ') : '다 있음'];
  });
}

console.log('━━ 사건 · 난이도 ━━');
{
  check('새 시작 프리셋 — 평화 120cr·1kg·900cr / 보통 195·2·600 / 위험 270·3·400', () => {
    const want = { peace: { interest: 120, fuel_need: 1, credits: 900 }, normal: { interest: 195, fuel_need: 2, credits: 600 }, hard: { interest: 270, fuel_need: 3, credits: 400 } };
    const got = Object.fromEntries(Object.keys(want).map((id) => {
      const r = engine.applyPreset(S, fresh(S), id);
      return [id, r.applied ? pick(S, r.state, ['interest', 'fuel_need', 'credits']) : '없음'];
    }));
    return [J(got) === J(want), J(got)];
  });
  check('위기 — 연료 3으로 월요일 ⏩ → 화 아침에서 crisis, 풀림 (검토 초점 3)', () => {
    const r = turn(S, fresh(S, { fuel: 3 }), { ff: true });
    return [J(r.state.meta.ffRan) === J({ days: 1, stop: 'crisis', from: '월', to: '화' }) && !r.state.meta.ff, J(r.state.meta.ffRan) + ` ff=${J(r.state.meta.ff)}`];
  });
  // 목마름도 추위·배고픔처럼 컨디션을 깎는다 — 식수가 바닥난 아침에 서야 식수 날을 넣을 수 있다 (최종 검토 판단 보류 → 발견)
  check('식수가 떨어지면 ⏩가 그 아침에서 선다 (식수 1로 월요일 ⏩ → 화 아침 crisis)', () => {
    const Q = quiet();
    const r = turn(Q, fresh(Q, { water: 1 }), { ff: true });
    return [J(r.state.meta.ffRan) === J({ days: 1, stop: 'crisis', from: '월', to: '화' }), J(r.state.meta.ffRan) + ` 식수 ${r.state.vars.water}`];
  });
  check('사건 날 — 게이지 95로 월요일 ⏩ → event로 선다', () => {
    const r = turn(S, fresh(S, { re_gauge: 95 }), { ff: true });
    return [r.state.meta.ffRan?.stop === 'event', J(r.state.meta.ffRan)];
  });
  const notified = (st, word) => J(st.meta.pendingNotifies || []).includes(word);
  check('연체가 2가 되는 턴에 압류 경고 한 번 · 다음 턴엔 다시 안 옴', () => {
    const s1 = turn(S, withSunday({ late: 1 }), { arm: ['sleep'] }).state;   // 일요일 미납 → 연체 2
    const s2 = turn(S, s1, { arm: ['sleep'] }).state;
    return [s1.vars.late === 2 && notified(s1, '압류') && !notified(s2, '압류'), J({ late: s1.vars.late, n1: s1.meta.pendingNotifies, n2: s2.meta.pendingNotifies })];
  });
  check('빚을 다 갚으면 청산 통지 한 번', () => {
    const s1 = turn(S, withSunday({ debt: 400, credits: 600 }), { arm: ['pay_principal'] }).state;
    return [s1.vars.debt === 0 && notified(s1, '완납'), J({ debt: s1.vars.debt, n: s1.meta.pendingNotifies })];
  });
  check('사건 여덟 — 하나씩 터뜨려도 통지가 오고 값이 범위 안', () => {
    const table = S.rules?.randomEvents?.table || [];
    const bad = [];
    for (const ev of table) {
      const one = JSON.parse(J(S));
      one.rules.randomEvents.table = [ev];
      const st = turn(one, fresh(one, { liquor: 5, intimacy: 40, re_gauge: 99 }), { arm: ['sleep'] }).state;
      if (!notified(st, ev.notify.slice(0, 8))) bad.push(`${ev.id}:통지 없음`);
      for (const v of one.vars) {
        const x = st.vars[v.id];
        if ((v.type === 'int' || v.type === 'float') && (!Number.isFinite(x) || x < v.min || x > v.max)) bad.push(`${ev.id}:${v.id}=${x}`);
      }
    }
    return [table.length === 8 && bad.length === 0, bad.join(' ') || `${table.length}종`];
  });
}

console.log('━━ 상태창 · 현황 · 지시문 · 보조 ━━');
{
  const { renderStatusHtml } = SC.require('render');
  check('검증 오류 0 · 경고 0', () => {
    const v = validateSchema(S);
    return [v.errors.length === 0 && v.warnings.length === 0, J({ e: v.errors.slice(0, 2), w: v.warnings.slice(0, 3) })];
  });
  check('상태창 렌더 — 그룹 다섯 · 미치환 0', () => {
    const html = String(renderStatusHtml(S, fresh(S)));
    const left = html.replace(/<style[\s\S]*?<\/style>/g, '').match(/\{[a-z_]+\}/g) || [];
    const groups = (S.statusUI?.groups || []).length;
    return [groups === 5 && left.length === 0 && html.includes('컨디션') && html.includes('소지금'), J({ groups, left, len: html.length })];
  });
  check('첫 주 일요일 전송 프롬프트에 현황·지시문이 실린다', () => {
    const p = String(engine.sendPhase(S, withSunday({}), { rng: seededRng('tycoon', 'prompt', 's') }).promptBlock);
    // 지시문 [결]이 배치 등급을 쓰라고 하니 현황이 그 값을 준다 — 안 주면 모델이 등급을 지어낸다 (최종 검토 사소 8 → 중요)
    const need = ['우유 21병', '꿀 5병', '소지금 600cr', '이번 주 이자 195cr', '배치 등급 B', '[결]', '[숫자]', '[장면]'];
    const miss = need.filter((w) => !p.includes(w));
    return [miss.length === 0, miss.length ? '없음: ' + miss.join(', ') : '다 있음'];
  });
  check('보조 허용 셋(skip_min · location · intimacy) · 요청서에 day_passed 있고 skip_day 없음', () => {
    const ids = (S.updater?.allow || []).map((a) => a.id).sort();
    const p = J(engine.buildAuxPrompt(S, fresh(S), '아즈키가 배양조 구역으로 걸어갔다.', '일하러 가자', ''));
    return [J(ids) === J(['intimacy', 'location', 'skip_min']) && p.includes('day_passed') && !p.includes('skip_day'),
      J({ ids, day_passed: p.includes('day_passed'), skip_day: p.includes('skip_day') })];
  });
}

console.log('━━ 마지막 검토에서 미룬 것 (v1.29.1) ━━');
{
  check('일요일 23:30에 보조가 60분을 적어도 일요일 — 🌙를 눌러야 주간 마감(연체 1)', () => {
    const Q = quiet();
    let s = week1Sunday(Q);
    for (const m of [720, 270]) s = turn(Q, s, { changes: { skip_min: m } }).state;   // 07:00 → 23:30
    const over = turn(Q, s, { changes: { skip_min: 60 } }).state;
    const slept = turn(Q, over, { arm: ['sleep'] }).state;
    const got = { over: look(Q, over, 'weekday') + look(Q, over, 'clock'), slept: look(Q, slept, 'weekday') + look(Q, slept, 'clock'), late: slept.vars.late };
    return [J(got) === J({ over: '일23:59', slept: '월07:00', late: 1 }), J(got)];
  });
  check('때 이름 — 아침 · 낮 · 오후 · 저녁 · 밤, 경계 시각마다', () => {
    const { EPOCH_KEY } = SC.require('time');
    const tod = (h) => { const s = fresh(S); s.vars[EPOCH_KEY] += (h - 7) * 60; return look(S, s, 'tod'); };
    const got = [7, 10, 11, 13, 14, 16, 17, 19, 20, 23].map(tod).join(' ');
    return [got === '아침 아침 낮 낮 오후 오후 저녁 저녁 밤 밤', got];
  });
  check('상태창과 현황엔 때만 — 숫자 시각은 안 보이고, 보조만 [지금]에서 본다', () => {
    const s = fresh(S), html = String(SC.require('render').renderStatusHtml(S, s)).replace(/<style[\s\S]*?<\/style>/g, '');
    const p = String(engine.sendPhase(S, s, { rng: seededRng('tycoon', 'tod', 's') }).promptBlock);
    const aux = String(engine.buildAuxPrompt(S, s, '아즈키가 웃었다.', '안녕', ''));
    const got = { 창: html.includes('아침'), 창숫자: /\d\d:\d\d/.test(html), 현황: p.includes('(월) 아침'), 현황숫자: /\d\d:\d\d/.test(p), 보조: aux.includes('07:00') };
    return [J(got) === J({ 창: true, 창숫자: false, 현황: true, 현황숫자: false, 보조: true }), J(got)];
  });
  check('자정을 넘긴 장면은 밤에 멈추고, 날이 새면(day_passed) 정산하고 이튿날 아침', () => {
    const Q = quiet();
    let s = fresh(Q);
    for (const m of [720, 270, 120, 120]) s = turn(Q, s, { changes: { skip_min: m } }).state;
    const n = turn(Q, s, { dayPassed: true }).state;
    const aux = String(engine.buildAuxPrompt(Q, s, '둘은 밤을 새웠다.', '', ''));
    const got = { 밤: look(Q, s, 'weekday') + look(Q, s, 'tod') + s.vars.milk, 새벽: look(Q, n, 'weekday') + look(Q, n, 'tod') + n.vars.milk, 안내: aux.includes('밤을 새워 날이 밝') };
    return [J(got) === J({ 밤: '월밤0', 새벽: '화아침11', 안내: true }), J(got)];
  });
  check('빚을 다 갚았으면 이자 버튼이 안 걸리고, 일요일을 넘겨도 연체 0', () => {
    const Q = quiet();
    const s = week1Sunday(Q); Object.assign(s.vars, { debt: 0, credits: 600 });
    const btn = engine.toggleAction(Q, s, 'pay_interest');
    const n = turn(Q, s, { arm: ['sleep'] }).state;
    return [!btn.armed && n.vars.late === 0 && look(Q, s, 'paid_label') === '빚 없음', J({ armed: !!btn.armed, late: n.vars.late, label: look(Q, s, 'paid_label') })];
  });
  check('⏩ 날 줄에 하루 살림이 다 보이고 장부용 변수는 안 보인다', () => {
    const p = String(turn(quiet(), fresh(quiet()), { ff: true }).send.promptBlock);
    const mon = p.split('\n').find((l) => l.startsWith('[월]')) || '';
    const need = ['우유 +11', '식수 -1', '연료 -2', '사료 -2', '컨디션 -6'], miss = need.filter((w) => !mon.includes(w));
    return [miss.length === 0 && !/누계|생산일 수|굴림/.test(p), mon];
  });
  check('⏩ 멈춘 까닭이 사람 말로 (연료 · 사료 · 식수 · 지침 · 배고픔)', () => {
    const why = (vars) => engine.armFastForward(S, fresh(S, vars), true).blocked || '';
    const got = [why({ fuel: 0 }), why({ feed: 0 }), why({ water: 0 }), why({ condition: 10 }), why({ satiety: 5 }), why({ fuel: 0, feed: 0 })];
    return [['연료', '사료', '식수', '지쳤', '굶주', '연료'].every((w, i) => got[i].includes(w)) && got.every((g) => !/[a-z]{3}/.test(g)), got.join(' / ')];
  });
  check('장면 팩 쓰임새에 적힌 이름이 다 실제 값', () => {
    const u = S.assets.packs.find((p) => p.id === 'azki_scene').usage;
    const names = (u.match(/[a-z][a-z_]*(?:\.[a-z]+)?/g) || []).filter((w) => !['normal', 'hard', 'cum'].includes(w));
    const miss = names.filter((n) => !SCENE_VALUES.includes(n));
    return [names.length >= 7 && miss.length === 0 && u.length <= 200, miss.join(', ') || `${names.length}개 · ${u.length}자`];
  });
  check('사건 통지가 없는 시스템(시세 변동)을 말하지 않는다', () => [!J(S.rules).includes('시세'), '']);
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
  check('배경 이름 103개 — 폴더에서 뽑은 목록이 있으면 그것과 같다', () => {
    const real = NAMES.bg ? [...NAMES.bg].sort() : null;
    const bases = real && [...new Set(real.map(baseOf))].sort();
    const diff = real ? [...BG_NAMES.filter((n) => !bases.includes(n)).map((n) => '폴더에 없음 ' + n), ...bases.filter((n) => !BG_NAMES.includes(n)).map((n) => '표에 없음 ' + n)] : [];
    return [BG_NAMES.length === 103 && diff.length === 0, diff.slice(0, 5).join(', ') || (real ? `폴더 ${real.length}장과 같음` : '표만 봄 — 폴더 목록은 집 PC에서 list-assets.js')];
  });
  check('VN 켜짐 · 장소 14곳과 날씨 넷의 낱말이 다 있다', () => {
    const c = vn.vnConfig(S);
    const enumOf = (id) => S.vars.find((v) => v.id === id).enum;
    const miss = [...enumOf('location').filter((x) => !c?.bg.places[x]), ...enumOf('weather').filter((x) => !c?.bg.weather?.[x])];
    return [!!c && miss.length === 0, miss.join(', ') || '다 있음'];
  });
  check('장소 14 × 24시간 × 날씨 넷 — 배경이 늘 있고, 103장이 다 한 번은 쓰인다', () => {
    const used = new Set(), none = [];
    for (const location of Object.keys(LOCATION_BG)) for (let h = 0; h < 24; h++) for (const weather of Object.keys(WEATHER_BG)) {
      const n = at(location, `${String(h).padStart(2, '0')}:00`, weather);
      if (n) used.add(n); else none.push(`${location} ${h}시 ${weather}`);
    }
    const idle = BG_NAMES.filter((n) => !used.has(n));
    return [none.length === 0 && idle.length === 0, none[0] || idle.slice(0, 5).join(', ') || `${used.size}장`];
  });
  check('자리마다 맞는 그림 — 새 판 숙소 07:00 · 비 오는 아침 · 저녁 · 밤 · 한 장짜리', () => {
    const want = [
      ['숙소', '07:00', '맑음', 'bg.quarters.dawn'], ['숙소', '07:00', '비', 'bg.quarters.day.rain'], ['숙소', '08:00', '맑음', 'bg.quarters.day.clear'],
      ['하역장', '07:00', '맑음', 'bg.dock.day.clear'], ['하역장', '05:00', '눈', 'bg.dock.night.snow'], ['배양조 구역', '16:59', '흐림', 'bg.tanks.day.cloudy'],
      ['밭', '17:00', '맑음', 'bg.farm.evening.clear'], ['밀브룩', '20:00', '비', 'bg.millbrook.night.rain'], ['보일러실', '23:00', '눈', 'bg.boiler'],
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
  check('장소를 옮긴 응답 — 보조에게 move_at을 묻고, 그 자리부터 배경이 바뀐다', () => {
    const text = '<img="azki.nude.smile">\n"일하러 가요, 매니저님."\n\n둘은 배양조 앞에 섰다.\n\n<img="azki.nude.curious">\n"온도가 좀 낮네요."';
    const ask = J(engine.buildAuxPrompt(S, fresh(S), text, '일하러 가자', '')).includes('move_at');
    const st0 = fresh(S);
    const st1 = turn(S, st0, { changes: { location: '배양조 구역', skip_min: 90, move_at: '둘은 배양조 앞에 섰다' } }).state;
    const from = scene(st0), end = scene(st1);
    const r = vn.renderVnMessage(text, {
      cfg: vn.vnConfig(S), n: 1, assetSet: assetsMod.assetNameSet([...NAMES.face, ...NAMES.scene, ...BG_NAMES]), picks: new Map(), packs: S.assets.packs,
      startWords: from.words, startPlace: from.place, endWords: end.words, endPlace: end.place, moveAnchor: st1.meta.vnMove?.anchor ?? null,
      prevChars: [], statusHtml: '', statusTop: false, buttons: [], fsOk: false, fs: null,
    });
    const bgs = [...new Set(String(r.html).match(/bg\.[a-z_.]+/g) || [])];
    return [ask && J(bgs) === J(['bg.quarters.dawn', 'bg.tanks.day.clear']), J({ ask, bgs })];
  });
}

if (bad) { console.log(`\n❗ ${bad}건 — 저장하지 않는다`); process.exit(1); }
fs.writeFileSync(__P('바이오로이드-스키마.json'), JSON.stringify(S, null, 2) + '\n');
console.log(`\n저장: 바이오로이드-스키마.json (${(fs.statSync(__P('바이오로이드-스키마.json')).size / 1024).toFixed(1)}KB)`);
