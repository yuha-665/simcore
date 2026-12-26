'use strict';
// 눈 속의 난로 — 아즈키와 둘이 겨울을 나는 작은 생존 봇. 심코어 신기능(태블릿 · 바로 처리 · VN 무대 · 시작 화면 · 지도)의 본보기를 겸한다.
//
//   node 설원/snow-vars.js  → 설원/설원-스키마.json      (검사기 · 진단 · 60일 굴려 보기까지 같이 돈다)
//   node 설원/make-card.js  → 카드 한 벌(charx)          (그림 · 소리 · 로어북까지)
//
// 태생: 2026-12-24 기초공사 시험. 규격서만 본 에이전트가 한 번에 쓴 초안(오류 0 · 경고 1)이 뼈대다. 사람 손으로 고친 곳은 README에.
// 시간은 고르지 않게 흐른다(한 응답이 10분일 수도 다섯 시간일 수도) — 줄어드는 것은 전부 turn_hour로 센다. 응답 수로 세지 말 것.
const fs = require('fs'), path = require('path');
const SKIN = require('./skin');
const S = (id, expr) => ({ set: id, expr });

// ── 숫자표 ────────────────────────────────────────────────────────────
const N = {
  walk: { 숲길: 30, 주택가: 40, 호수: 50, 상가: 80, 기차역: 140, 관측소: 180 },   // 대피소에서 걸어서(분)
  drain: { food: 1.7, water: 2.5, azNear: 2.6, azApart: 1.6, azOut: 0.8, stam: 5 },   // 시간당
  hard: { 평화: { drain: 0.75, temp: 4, loot: 1.2, storm: 3, parts: 8 }, 보통: { drain: 1, temp: 0, loot: 1, storm: 9, parts: 10 }, 위험: { drain: 1.08, temp: -3, loot: 1.08, storm: 16, parts: 12 } },
  start: { 평화: { wood: 12, cans: 10, bottles: 5, med: 3, fire: 6 }, 보통: { wood: 6, cans: 5, bottles: 3, med: 1, fire: 3 }, 위험: { wood: 4, cans: 4, bottles: 2, med: 0, fire: 2 } },
  // 한 시간 뒤져 나오는 양의 열 배 [최소, 최대]
  loot: { 숲길: { wood: [18, 30] }, 주택가: { cans: [10, 20], wood: [5, 12] }, 상가: { cans: [15, 27], med: [2, 7], wood: [5, 12] }, 호수: { fish: [9, 15] }, 기차역: { parts: [3, 6], cans: [8, 16], wood: [10, 20] } },
  // 뒤질 것이 남은 시간: [처음, 최대, 하룻밤에 늘어나는 양]. 통조림은 줄기만 하고 숲과 호수는 다시 찬다 — 겨울이 깊을수록 자연에 기댄다
  left: { 숲길: [9, 12, '3'], 주택가: [7, 8, '(elapsed % 3 == 2 ? 1 : 0)'], 호수: [8, 10, '4'], 상가: [14, 16, '(elapsed % 2 == 1 ? 1 : 0)'], 기차역: [22, 24, '(elapsed % 2 == 0 ? 1 : 0)'] },
  eat: 45, eatFish: 35, drink: 35, feed: 35, feedFish: 30, log: 3, cure: 30,
};
const PLACES = Object.keys(N.walk), LOOT = Object.keys(N.loot);
const LEFT = { 숲길: 'left_forest', 주택가: 'left_town', 호수: 'left_lake', 상가: 'left_mall', 기차역: 'left_station' };
/** 이름마다 다른 값을 고르는 식 */
const pickBy = (v, table, other) => Object.entries(table).reduceRight((rest, [k, x]) => `(${v} == "${k}" ? ${x} : ${rest})`, String(other));
const byHard = (k) => pickBy('hard', { 평화: N.hard.평화[k], 위험: N.hard.위험[k] }, N.hard.보통[k]);
const walkTo = (p) => `round((loc == "대피소" ? ${N.walk[p]} : abs(${N.walk[p]} - here_min) + 20) * slow)`;   // 바깥끼리는 차이 + 20분, 눈보라면 1.5배
const TO_MORNING = '((7*60 - (hour*60 + minute)) + 1439) % 1440 + 1';

// ── 변수 ──────────────────────────────────────────────────────────────
const int = (id, label, init, max, group, more) => ({ id, label, type: 'int', init, min: 0, max, group, ...more });
const gauge = (id, label, init, group, desc, max = 100) => ({ id, label, type: 'float', init, min: 0, max, group, quiet: true, ...(desc ? { desc } : {}) });
const book = (v) => ({ ...v, group: '장부', quiet: true });
const vars = [
  gauge('warmth', '체온', 80, '나'), gauge('food', '포만', 70, '나', 'User fullness 0-100. Falls by itself with time.'), gauge('water', '수분', 60, '나', 'User hydration 0-100. Falls by itself with time.'),
  gauge('hp', '체력', 100, '나', 'User health 0-100. At 0 the system handles the collapse.'),
  gauge('az_food', '아즈키 열량', 70, '아즈키', "Azuki's fuel 0-100. Falls by itself with time."), gauge('az_stam', '아즈키 기운', 80, '아즈키'),
  int('bond', '친밀도', 30, 100, '아즈키', { desc: 'Trust between the two. Moves slowly: 0 in most replies.' }),
  { id: 'close', label: '붙어 있음', type: 'bool', init: true, group: '아즈키', desc: 'true while the two keep close and share her warmth, false when they clearly keep apart.' },
  gauge('fire', '난로 불', 3, '대피소', 'Hours of fire left in the stove (max 12). Falls by itself with time.', 12),
  int('wood', '장작', 6, 60, '물자', { format: '{v}개' }), int('cans', '통조림', 5, 60, '물자', { format: '{v}개' }), int('fish', '생선', 0, 30, '물자', { format: '{v}마리' }), int('bottles', '물', 3, 20, '물자', { format: '{v}병' }),
  int('med', '약', 1, 20, '물자', { format: '{v}개' }), int('parts', '부품', 0, 30, '물자', { format: '{v}개' }),
  { id: 'weather', label: '날씨', type: 'enum', init: '맑음', enum: ['맑음', '흐림', '눈', '눈보라'], group: '바깥' },
  { id: 'loc', label: '있는 곳', type: 'enum', init: '대피소', enum: ['대피소', ...PLACES], group: '바깥', desc: 'Where the two are when the reply ends.' },
  { id: 'radio', label: '무전기', type: 'enum', init: '고장', enum: ['고장', '수리됨', '신호 보냄'], group: '바깥' },
  { id: 'hard', label: '난이도', type: 'enum', init: '보통', enum: ['평화', '보통', '위험'], group: '바깥' },
  // 장부용 — 어디에도 안 보인다
  book({ id: 'skip_min', label: '흐른 시간(분)', type: 'int', init: 0, min: 0, max: 1440, desc: 'Leave empty — report the clock instead.' }),
  book({ id: 'out_min', label: '바깥에 있던 시간(분)', type: 'float', init: 0, min: 0, max: 1440, desc: 'Only when the reply ends under a roof (대피소, 상가, 관측소): how many of the minutes that passed were spent in the open air. Otherwise leave it out.' }),
  book({ id: 'search_at', label: '뒤진 곳', type: 'enum', init: '없음', enum: ['없음', ...LOOT], desc: 'The place they actually searched for supplies in this reply. Leave it out if they only walked, looked around or talked.' }),
  book({ id: 'search_h', label: '뒤진 시간', type: 'int', init: 0, min: 0, max: 8, desc: 'Whole hours spent searching at search_at in this reply, walking not included.' }),
  ...LOOT.map((p) => book(int(LEFT[p], `${p}에 남은 것`, N.left[p][0], N.left[p][1]))),
  // 지난 수색 — 버튼이면 보내는 순간 굴려 그 장면에서 말하고, 말로 뒤졌으면 응답 뒤에 굴려 다음 장면에서 말한다
  book({ id: 'got_at', label: '지난 수색', type: 'enum', init: '없음', enum: ['없음', ...LOOT] }), book({ id: 'got_new', label: '수색 결과를 전할 차례', type: 'bool', init: false }),
  book(int('got_wood', '찾은 장작', 0, 60)), book(int('got_cans', '찾은 통조림', 0, 60)), book(int('got_fish', '잡은 생선', 0, 30)), book(int('got_med', '찾은 약', 0, 20)), book(int('got_parts', '찾은 부품', 0, 30)),
  book({ id: 'down_day', label: '쓰러진 날', type: 'int', init: -1, min: -1 }), book({ id: 'touched', label: '수첩으로 처리함', type: 'bool', init: false }), book({ id: 'started', label: '시작함', type: 'bool', init: false }),
];

const derived = [
  { id: 'prep', label: '시작 전', expr: 'elapsed == 0 and not started' },
  { id: 'night', label: '밤', expr: 'hour >= 18 or hour < 7' },
  { id: 'sun_left', label: '해 지기까지', expr: 'night ? 0 : round((18 - hour - minute / 60) * 10) / 10', format: '{v}시간' },
  { id: 'temp', label: '기온', format: '{v}도', expr: `round((elapsed <= 30 ? -8 - elapsed * 0.3 : min(12, -17 + (elapsed - 30) * 0.7)) + (night ? -6 : (hour >= 11 and hour < 16 ? 2 : 0)) + ${pickBy('weather', { 눈보라: -8, 눈: -2, 흐림: 1 }, 0)} + ${byHard('temp')})` },
  { id: 'drain', label: '소모 배율', expr: byHard('drain') },
  { id: 'heat_pot', label: '아즈키가 나눠 줄 수 있는 온기', expr: 'az_food < 20 ? 0 : (az_food >= 50 ? 3.5 : 2) + bond * 0.02' },
  { id: 'az_heat', label: '나눠 받는 온기', expr: 'close ? heat_pot : 0' },
  { id: 'loss_out', label: '바깥 체온 손실(시간당)', expr: 'max(-2, (12 - temp) * 0.5 * (weather == "눈보라" ? 1.6 : 1) - az_heat)' },
  { id: 'loss_in', label: '불 없는 실내 체온 손실(시간당)', expr: 'max(-3, (12 - temp) * 0.275 - az_heat)' },
  { id: 'roofed', label: '지붕 아래', expr: 'loc == "대피소" or loc == "상가" or loc == "관측소"' },
  { id: 'here_min', label: '대피소까지(분)', expr: pickBy('loc', N.walk, 0) },
  { id: 'slow', label: '걸음 배율', expr: 'weather == "눈보라" ? 1.5 : 1' },
  { id: 'here_left', label: '여기 남은 것', expr: pickBy('loc', LEFT, 0) },
  { id: 'loot_mul', label: '수색 배율', expr: `(night ? 0.5 : 1) * (weather == "눈보라" ? 0.6 : 1) * (az_stam < 20 ? 0.6 : 1) * ${byHard('loot')}` },
  { id: 'storm_pct', label: '눈보라 확률', expr: `elapsed < 2 or elapsed >= 55 ? 0 : ${byHard('storm')} + (elapsed >= 20 and elapsed < 45 ? 4 : 0)` },
  { id: 'need_parts', label: '필요한 부품', expr: byHard('parts') },
  { id: 'run', label: '소모 켜짐', expr: 'down_day < 0 ? 1 : 0' },
  { id: 'sleep_h', label: '아침까지(시간)', expr: `round((${TO_MORNING}) / 60)` },
  { id: 'fire_left', label: '난로 불', expr: 'round(fire * 10) / 10', format: '{v}시간' },
  { id: 'got_say', label: '지난 수색에서 나온 것', expr: '(got_wood + got_cans + got_fish + got_med + got_parts <= 0) ? "아무것도 없음" : ((got_wood > 0 ? "장작 " + got_wood + "개  " : "") + (got_cans > 0 ? "통조림 " + got_cans + "개  " : "") + (got_fish > 0 ? "생선 " + got_fish + "마리  " : "") + (got_med > 0 ? "약 " + got_med + "개  " : "") + (got_parts > 0 ? "부품 " + got_parts + "개" : ""))' },
];

// ── 흐른 시간만큼 ─────────────────────────────────────────────────────
// 추위는 바깥 → 불 곁 → 불 꺼진 실내 순서로 셈하고, 체온이 못 버틴 만큼은 체력이 받는다. 위에서부터 차례로 도니 순서를 바꾸지 말 것
const IN_H = '(turn_hour - out_min / 60)', DARK = 'max(0, turn_hour - out_min / 60 - (loc == "대피소" ? fire : 0))', D = N.drain;
const onTurn = [
  S('got_new', 'false'),
  S('out_min', 'roofed ? min(out_min, turn_hour * 60) : turn_hour * 60'),
  S('hp', 'max(0, hp - run * max(0, out_min / 60 * loss_out - warmth) * 0.8)'),
  S('warmth', 'clamp(warmth - run * out_min / 60 * loss_out, 0, 100)'),
  S('warmth', `clamp(warmth + run * (loc == "대피소" ? min(fire, ${IN_H}) : 0) * 10, 0, 100)`),
  S('hp', `max(0, hp - run * max(0, ${DARK} * loss_in - warmth) * 0.8)`),
  S('warmth', `clamp(warmth - run * ${DARK} * loss_in, 0, 100)`),
  S('fire', 'max(0, fire - run * turn_hour)'),
  S('hp', `max(0, hp - run * (max(0, turn_hour * ${D.food} * drain - food) * 1.5 + max(0, turn_hour * ${D.water} * drain - water) * 1.6))`),
  S('food', `clamp(food - run * turn_hour * ${D.food} * drain, 0, 100)`),
  S('water', `clamp(water - run * turn_hour * ${D.water} * drain, 0, 100)`),
  S('hp', 'hp > 0 and warmth >= 50 and food >= 30 and water >= 30 ? min(100, hp + run * turn_hour * 1.5) : hp'),
  S('az_food', `clamp(az_food - run * drain * (turn_hour * (close ? ${D.azNear} : ${D.azApart}) + out_min / 60 * ${D.azOut}), 0, 100)`),
  S('az_stam', `clamp(az_stam + run * (${IN_H} * (az_food >= 20 ? 3 : 1) - out_min / 60 * ${D.stam}), 0, 100)`),
  // 말로 뒤졌는데 한쪽만 적혀 오면 채운다
  S('search_at', 'search_h > 0 and search_at == "없음" and here_left > 0 ? loc : search_at'),
  S('search_h', 'search_at == "없음" ? 0 : (search_h > 0 ? search_h : clamp(round(turn_hour), 1, 6))'),
  S('out_min', '0'), S('touched', 'false'), S('started', 'true'),
];

// 수색 한 번 — search_at · search_h를 읽는다. 버튼(보내는 순간)과 말로 한 수색(응답 뒤)이 같은 것을 돈다
const SEARCH = (() => {
  const left = pickBy('search_at', LEFT, 0), got = (k) => {
    const t = Object.fromEntries(LOOT.filter((p) => N.loot[p][k]).map((p) => [p, `rand(${N.loot[p][k].join(', ')})`]));
    return S(`got_${k}`, `round(min(search_h, ${left}) * ${pickBy('search_at', t, 0)} / 10 * loot_mul)`);
  };
  const kinds = ['wood', 'cans', 'fish', 'med', 'parts'];
  return [...kinds.map(got), ...kinds.map((k) => S(k, `${k} + got_${k}`)), ...LOOT.map((p) => S(LEFT[p], `search_at == "${p}" ? max(0, ${LEFT[p]} - search_h) : ${LEFT[p]}`)),
    S('got_at', 'search_at'), S('got_new', 'true'), S('search_h', '0'), S('search_at', '"없음"')];
})();

const events = [
  { id: 'searched', when: 'search_at != "없음" and search_h > 0', effects: SEARCH },
  { id: 'collapse', when: 'hp <= 0 and down_day < 0',
    effects: [
      S('down_day', 'elapsed'), S('loc', '"대피소"'), S('skip_min', '1440'), S('out_min', '0'), S('search_h', '0'), S('search_at', '"없음"'),
      S('hp', '40'), S('warmth', '60'), S('food', 'max(food, 35)'), S('water', 'max(water, 35)'), S('az_food', 'max(az_food, 40)'), S('az_stam', '30'), S('bond', 'min(100, bond + 3)'),
      S('wood', 'max(5, floor(wood * 0.6))'), S('cans', 'max(2, floor(cans * 0.7))'), S('fire', '3'),
    ],
    notify: '매니저가 쓰러졌다. 아즈키가 업고 대피소로 돌아와 난로를 지키며 꼬박 하루를 돌봤고, 그 사이 물자가 조금 줄었다. 다음 장면은 하루 뒤 대피소에서 눈을 뜨는 데서 시작한다. 죽음으로 그리지 않는다.' },
  { id: 'wake_again', when: 'down_day >= 0 and elapsed > down_day', effects: [S('down_day', '-1')] },
  { id: 'spring', once: true, when: 'elapsed >= 58', notify: '처마 끝에서 눈 녹은 물이 떨어진다. 긴 겨울이 끝나고 봄이 오고 있다. 이야기는 끝나지 않고 이어진다.' },
];
// 하루에 14씩 차서 100이면 하나 — 이레에 한 번꼴 (유저 기준: 잦으면 끝없이 사건만 본다)
const randomEvents = { gauge: { perDay: 14, jitter: 0.5, cooldown: 3 }, table: [
  { id: 'wolf_tracks', weight: 3, cooldown: 14, effects: [S('az_stam', 'max(0, az_stam - 8)')], notify: '눈밭에 늑대 발자국이 나 있다. 싸움은 없다. 아즈키가 한동안 곁을 지키며 경계한다.' },
  { id: 'aurora', weight: 2, cooldown: 20, when: 'night and weather == "맑음"', effects: [S('bond', 'min(100, bond + 3)')], notify: '밤하늘에 오로라가 길게 걸린다. 둘은 잠시 할 일을 잊고 올려다본다.' },
  { id: 'radio_hiss', weight: 2, cooldown: 15, when: 'radio == "고장"', effects: [S('left_station', 'min(24, left_station + 4)')], notify: '멀리서 무전 잡음이 짧게 들렸다 끊긴다. 기차역 쪽이다. 아직 못 뒤진 통신칸이 있는 모양이다.' },
  { id: 'sudden_storm', weight: 2, cooldown: 12, when: 'weather != "눈보라" and elapsed >= 2 and elapsed < 50', effects: [S('weather', '"눈보라"')], notify: '하늘이 순식간에 하얗게 닫히고 눈보라가 몰아친다. 자고 일어날 때까지 그치지 않는다.' },
  { id: 'old_note', weight: 3, cooldown: 12, effects: [S('left_mall', 'min(16, left_mall + 3)')], notify: '누군가 남긴 쪽지를 발견한다. 상가 안쪽 창고에 먹을 것을 숨겨 두었다는 짧은 글이다. 쓴 사람은 만날 수 없다.' },
] };

// ── 액션 ──────────────────────────────────────────────────────────────
// 바로 처리한 일을 본문이 장면으로 쓰면 보조가 또 셀 수 있다 → touched가 그 턴만 물자 칸을 잠근다
const now = (id, label, when, inject, effects) => ({ id, label, mode: 'oneshot', instant: true, when, inject: `${inject} (장부 반영 끝)`, effects: [...effects, S('touched', 'true')] });
const ro = (p) => (p === '기차역' ? '으로' : '로');
const go = (id, emoji, p) => ({ id, label: `${emoji} ${p}${ro(p)} 가기`, mode: 'oneshot', when: `loc != "${p}" and down_day < 0`,
  inject: `둘이 눈길을 걸어 ${p}${ro(p)} 간다. 도착해서 주위를 둘러보는 데까지만 그린다. 걸린 시간은 시스템이 셌다.`, effects: [S('skip_min', walkTo(p)), S('out_min', 'skip_min'), S('loc', `"${p}"`)] });
const pick = (id, label, name) => ({ id, label, mode: 'oneshot', instant: true, when: 'prep', effects: [S('hard', `"${name}"`), ...Object.entries(N.start[name]).map(([k, x]) => S(k, String(x)))] });
const actions = [
  pick('pick_peace', '🕊️ 평화로 시작', '평화'), pick('pick_normal', '🌨️ 보통으로 시작', '보통'), pick('pick_danger', '🐺 위험으로 시작', '위험'),
  now('add_wood', '🪵 장작 넣기', 'loc == "대피소" and wood > 0 and fire <= 9', '난로에 장작 하나를 넣었다.', [S('wood', 'wood - 1'), S('fire', `min(12, fire + ${N.log})`)]),
  now('melt', '🫖 눈 녹이기', 'loc == "대피소" and fire >= 1 and bottles <= 18', '난로 위에서 눈을 녹여 물 두 병을 만들었다.', [S('fire', 'max(0, fire - 1)'), S('bottles', 'bottles + 2')]),
  now('near', '🤝 붙어 있기', 'not close', '추위를 덜려고 아즈키 곁에 바짝 붙었다.', [S('close', 'true')]),
  now('apart', '↔️ 떨어져 있기', 'close', '아즈키의 열량을 아끼려고 조금 떨어져 있기로 했다.', [S('close', 'false')]),
  now('eat', '🥫 통조림 먹기', 'cans > 0 and food <= 90', '매니저가 통조림 하나를 먹었다.', [S('cans', 'cans - 1'), S('food', `min(100, food + ${N.eat})`)]),
  now('eat_fish', '🐟 생선 구워 먹기', 'loc == "대피소" and fire > 0 and fish > 0 and food <= 90', '난로에 생선 한 마리를 구워 매니저가 먹었다.', [S('fish', 'fish - 1'), S('food', `min(100, food + ${N.eatFish})`)]),
  now('drink', '💧 물 마시기', 'bottles > 0 and water <= 90', '매니저가 물 한 병을 마셨다.', [S('bottles', 'bottles - 1'), S('water', `min(100, water + ${N.drink})`)]),
  now('feed', '🫘 아즈키 먹이기', 'cans > 0 and az_food <= 90', '아즈키에게 통조림 하나를 건넸고, 아즈키가 맛있게 먹었다.', [S('cans', 'cans - 1'), S('az_food', `min(100, az_food + ${N.feed})`), S('bond', 'min(100, bond + 1)')]),
  now('feed_fish', '🎣 아즈키에게 생선 주기', 'fish > 0 and az_food <= 90', '아즈키에게 생선 한 마리를 건넸다. 아즈키는 굽지 않아도 잘 먹는다.', [S('fish', 'fish - 1'), S('az_food', `min(100, az_food + ${N.feedFish})`)]),
  now('use_med', '💊 약 쓰기', 'med > 0 and hp <= 90', '매니저가 약을 썼다.', [S('med', 'med - 1'), S('hp', `min(100, hp + ${N.cure})`)]),
  go('go_forest', '🌲', '숲길'), go('go_town', '🏘️', '주택가'), go('go_lake', '🎣', '호수'), go('go_mall', '🏬', '상가'), go('go_station', '🚉', '기차역'), go('go_obs', '🔭', '관측소'),
  { id: 'go_home', label: '🏠 돌아가기', mode: 'oneshot', when: 'loc != "대피소" and down_day < 0', inject: '둘이 눈길을 걸어 대피소로 돌아온다. 문을 닫고 난로 앞에 서는 데까지 그린다. 걸린 시간은 시스템이 셌다.',
    effects: [S('skip_min', 'round(here_min * slow)'), S('out_min', 'skip_min'), S('loc', '"대피소"')] },
  { id: 'search', label: '🔍 두 시간 뒤지기', mode: 'oneshot', when: 'here_left > 0 and loc != "호수" and down_day < 0', inject: '둘이 지금 있는 곳을 두 시간 동안 뒤진다. 현황의 「지난 수색」에 적힌 것을 이 장면에서 찾아낸다. 돌아가지 않고 그 자리에 머문다. 걸린 시간과 물자는 시스템이 셌다.',
    effects: [S('search_at', 'loc'), S('search_h', '2'), ...SEARCH, S('skip_min', '120')] },
  { id: 'fish_up', label: '🎣 두 시간 낚시하기', mode: 'oneshot', when: 'loc == "호수" and left_lake > 0 and down_day < 0', inject: '둘이 호숫가에서 두 시간 동안 낚시를 한다. 현황의 「지난 수색」에 적힌 만큼 잡는다. 돌아가지 않고 그 자리에 머문다. 걸린 시간과 물자는 시스템이 셌다.',
    effects: [S('search_at', '"호수"'), S('search_h', '2'), ...SEARCH, S('skip_min', '120')] },
  { id: 'rest', label: '☕ 세 시간 쉬기', mode: 'oneshot', when: 'roofed and down_day < 0', inject: '둘이 세 시간을 쉰다. 조용한 한 장면으로 그린다. 걸린 시간은 시스템이 셌다.', effects: [S('skip_min', '180')] },
  { id: 'sleep', label: '🌙 잠자기', mode: 'oneshot', dayClose: true, when: 'roofed and down_day < 0', inject: '둘이 잠자리에 든다. 밤을 짧게 그리고 다음 날 아침 일곱 시에 눈을 뜨는 데서 이어 간다. 난로의 불이 아침까지 못 갔으면 방이 식어 떨면서 깬다.',
    effects: [
      S('weather', 'elapsed >= 55 ? (rand(1, 100) <= 60 ? "맑음" : "흐림") : (rand(1, 100) <= storm_pct ? "눈보라" : (rand(1, 100) <= 35 ? "눈" : (rand(1, 100) <= 45 ? "흐림" : "맑음")))'),
      ...LOOT.map((p) => S(LEFT[p], `min(${N.left[p][1]}, ${LEFT[p]} + ${N.left[p][2]})`)),
      S('bond', 'min(100, bond + (az_food >= 30 ? 1 : 0))'), S('skip_min', TO_MORNING),
    ] },
  { id: 'fix_radio', label: '🔧 무전기 고치기', mode: 'oneshot', when: 'loc == "관측소" and radio == "고장" and parts >= need_parts', keywords: ['무전기를 고친', '무전기를 고쳐', '무전기 수리'],
    inject: '모아 온 부품으로 관측소의 무전기를 두 시간 걸려 고친다. 마지막에 불이 들어오고 잡음이 흐른다. 아직 신호는 보내지 않았다.', effects: [S('parts', 'parts - need_parts'), S('radio', '"수리됨"'), S('skip_min', '120')] },
  { id: 'send_signal', label: '📡 구조 신호 보내기', mode: 'oneshot', when: 'loc == "관측소" and radio == "수리됨"', keywords: ['구조 신호를 보낸', '구조 신호를 보내', '신호를 보낸다'],
    inject: '고친 무전기로 구조 신호를 보낸다. 한참 만에 잡음 너머로 사람 목소리가 짧게 답한다. 눈이 녹아 길이 열리면 찾아가겠으니 그때까지 버티라는 말이다. 이야기는 끝나지 않고 둘의 겨울이 이어진다.',
    effects: [S('radio', '"신호 보냄"'), S('bond', 'min(100, bond + 5)'), S('skip_min', '30')] },
];

// ── 수첩 (태블릿) ─────────────────────────────────────────────────────
const leftSay = (v) => `{${v} <= 0 ? "바닥났어요" : (${v} <= 3 ? "조금 남았어요" : "넉넉해요")}`;
const hm = (e) => `{floor((${e}) / 60) > 0 ? floor((${e}) / 60) + "시간 " : ""}{(${e}) % 60 > 0 ? (${e}) % 60 + "분" : ""}`;
const goInfo = (p, what) => ({ title: p, note: `${what} {loc == "${p}" ? "" : "걸어서 "}${hm(`loc == "${p}" ? 0 : ${walkTo(p)}`)}{loc == "${p}" ? "" : " 걸려요."}` + (LEFT[p] ? ` 찾을 것이 ${leftSay(LEFT[p])}.` : ''), button: `{loc == "${p}" ? "지금 여기예요" : "가기"}` });
const tr = (a, b, c) => `<div class="sct-tr" style="--c:64px 56px 1fr"><span>${a}</span><b>${b}</b><span>${c}</span></div>`;
const party = {
  label: '수첩', icon: '📓', nav: 'apps', unique: false, note: '둘이 겨울을 나며 적어 두는 수첩이에요.', css: SKIN.NOTEBOOK,
  home: { bar: ['{date} {clock}', '{weather} {temp}도'], right: '{fire <= 0 ? "난로가 꺼졌어요" : "난로 " + fire_left + "시간"}', todoLabel: '지금 급한 일', todoDone: '급한 일은 없어요. 난로 곁에서 숨을 돌려도 좋아요.', todo: [
    { when: 'warmth < 30', text: '몸이 얼고 있어요 — {loc == "대피소" ? "불을 지피고 붙어 있어요" : "대피소로 돌아가요"}', tab: 'stove', tone: 'bad' },
    { when: 'loc == "대피소" and fire <= 0', text: '난로가 꺼졌어요 — 장작 {wood}개 있어요', tab: 'stove', tone: 'bad' },
    { when: 'water < 25', text: '목이 말라요 — 물 {bottles}병 있어요', tab: 'meal', tone: 'bad' },
    { when: 'food < 25', text: '배가 고파요 — 통조림 {cans}개, 생선 {fish}마리 있어요', tab: 'meal', tone: 'bad' },
    { when: 'az_food < 30', text: '아즈키의 열이 식어 가요 — 먹을 것을 나눠 주세요', tab: 'meal', tone: 'bad' },
    { when: 'loc != "대피소" and sun_left * 60 < here_min * slow + 60', text: `{night ? "어두워졌어요" : "곧 해가 져요"} — 대피소까지 ${hm('round(here_min * slow)')} 걸려요`, tab: 'out', tone: 'warn' },
    { when: 'weather == "눈보라"', text: '눈보라가 쳐요 — 나가면 훨씬 빨리 얼어요', tab: 'out', tone: 'warn' },
    { when: 'loc == "대피소" and hour >= 17 and fire > 0 and fire < 31 - hour - minute / 60', text: '아침까지 불이 모자라요 — {fire_left}시간 뒤에 꺼져요', tab: 'stove', tone: 'warn' },
    { when: 'radio == "고장" and parts >= need_parts', text: '부품이 다 모였어요 — 관측소로 가요', tab: 'out', tone: 'ok' },
    { when: 'elapsed == 0 and loc == "대피소" and hour < 14', text: '첫날이에요 — 가까운 숲길에서 장작부터 모아요', tab: 'out', tone: 'ok' },
  ] },
  tabs: [
    { id: 'begin', label: '시작 준비', icon: '🧭', when: 'prep', note: '이야기를 시작하기 전에 난이도를 골라요. 시작한 뒤에는 바꿀 수 없어요.', actions: ['pick_peace', 'pick_normal', 'pick_danger'], actionInfo: {
      pick_peace: { title: '평화', note: '덜 춥고 배도 천천히 꺼져요. 물자도 넉넉해요.', button: '{hard == "평화" ? "골랐어요" : "고르기"}' },
      pick_normal: { title: '보통', note: '날마다 나가야 하지만 욕심내지 않으면 버틸 수 있어요.', button: '{hard == "보통" ? "골랐어요" : "고르기"}' },
      pick_danger: { title: '위험', note: '더 춥고 눈보라가 잦아요. 거의 빈손으로 시작해요.', button: '{hard == "위험" ? "골랐어요" : "고르기"}' } } },
    { id: 'stove', label: '난로', icon: '🔥', note: '불을 살피고, 쉬고, 잠드는 곳이에요. 불이 있으면 체온이 올라요.', sub: '{fire <= 0 ? "꺼졌어요" : "불 " + fire_left + "시간"}', badge: 'loc == "대피소" and fire <= 0 ? 1 : 0', actions: ['add_wood', 'melt', 'near', 'apart', 'rest', 'sleep'], actionInfo: {
      add_wood: { title: '장작 넣기', note: '하나에 세 시간 타요. 불은 열두 시간까지 채울 수 있어요. 장작이 {wood}개 남았어요.', button: '{loc != "대피소" ? "대피소에서만" : (wood <= 0 ? "장작이 없어요" : (fire > 9 ? "가득 찼어요" : "넣기"))}' },
      melt: { title: '눈 녹이기', note: '물 두 병이 나와요. 대신 불이 한 시간 줄어요. 물이 {bottles}병 있어요.', button: '{loc != "대피소" ? "대피소에서만" : (fire < 1 ? "불이 모자라요" : (bottles > 18 ? "물이 가득해요" : "녹이기"))}' },
      near: { title: '아즈키 곁에 붙기', note: '한 시간에 체온이 {round(heat_pot)}만큼 덜 식어요. 대신 아즈키가 더 빨리 배고파져요.', button: '붙기', showWhen: 'not close' },
      apart: { title: '조금 떨어지기', note: '아즈키의 열량을 아껴요. 불이 잘 타고 있을 때 좋아요.', button: '떨어지기', showWhen: 'close' },
      rest: { title: '세 시간 쉬기', note: '눈보라가 지나가길 기다리거나 기운을 차릴 때 눌러요.', button: '{roofed ? "쉬기" : "지붕 아래에서만"}' },
      sleep: { title: '잠자기', note: '다음 날 아침 일곱 시가 돼요. 아침까지 {sleep_h}시간, {loc == "대피소" ? "불은 " + fire_left + "시간 가요" : "여기는 불이 없어요"}.', button: '{roofed ? "자기" : "지붕 아래에서만"}' } } },
    { id: 'meal', label: '끼니', icon: '🥫', note: '먹고 마시고, 아즈키에게도 나눠 줘요. 먹을 것은 둘이 나눠야 해요.', sub: '통조림 {cans} · 생선 {fish} · 물 {bottles}', badge: '(food < 25 ? 1 : 0) + (water < 25 ? 1 : 0) + (az_food < 30 ? 1 : 0)', actions: ['eat', 'eat_fish', 'drink', 'feed', 'feed_fish', 'use_med'], actionInfo: {
      eat: { title: '통조림 먹기', note: `내 포만이 ${N.eat} 올라요. 지금은 {round(food)}.`, button: '{cans <= 0 ? "통조림이 없어요" : (food > 90 ? "배불러요" : "먹기")}' },
      eat_fish: { title: '생선 구워 먹기', note: `내 포만이 ${N.eatFish} 올라요. 불이 있는 난로에서만 구울 수 있어요.`, button: '{fish <= 0 ? "생선이 없어요" : (loc != "대피소" or fire <= 0 ? "불이 있어야 해요" : (food > 90 ? "배불러요" : "구워 먹기"))}' },
      drink: { title: '물 마시기', note: `내 수분이 ${N.drink} 올라요. 지금은 {round(water)}.`, button: '{bottles <= 0 ? "물이 없어요" : (water > 90 ? "목마르지 않아요" : "마시기")}' },
      feed: { title: '아즈키 먹이기', note: `아즈키의 열량이 ${N.feed} 올라요. 지금은 {round(az_food)}, 50 아래면 몸의 열이 약해져요.`, button: '{cans <= 0 ? "통조림이 없어요" : (az_food > 90 ? "배부르대요" : "나눠 주기")}' },
      feed_fish: { title: '아즈키에게 생선 주기', note: `아즈키의 열량이 ${N.feedFish} 올라요. 아즈키는 굽지 않아도 잘 먹어요.`, button: '{fish <= 0 ? "생선이 없어요" : (az_food > 90 ? "배부르대요" : "나눠 주기")}' },
      use_med: { title: '약 쓰기', note: `내 체력이 ${N.cure} 올라요. 지금은 {round(hp)}, 약은 {med}개 있어요.`, button: '{med <= 0 ? "약이 없어요" : (hp > 90 ? "아직 괜찮아요" : "쓰기")}' } } },
    { id: 'out', label: '나가기', icon: '🥾', page: '갈 곳', top: true, note: '갈 곳을 고르고, 도착하면 뒤져요. 먼 곳일수록 좋은 것이 나와요.', sub: '지금 {loc}',
      template: '<div class="sct-bds"><div class="sct-bd"><h4>지금 바깥은</h4><div class="sct-stats"><div class="sct-stat"><small>{weather}</small>{temp}도</div><div class="sct-stat"><small>해 지기까지</small>{night ? "이미 밤" : sun_left + "시간"}</div><div class="sct-stat"><small>한 시간에 체온</small>-{max(0, round(loss_out))}</div><div class="sct-stat"><small>지금 내 체온</small>{round(warmth)}</div></div></div><div class="sct-bd"><h4>지난 수색{got_at == "없음" ? "" : " — " + got_at}</h4><p>{got_at == "없음" ? "아직 뒤진 곳이 없어요." : got_say}</p></div></div>',
      actions: ['search', 'fish_up', 'go_home', 'fix_radio', 'send_signal', 'go_forest', 'go_town', 'go_lake', 'go_mall', 'go_station', 'go_obs'], actionInfo: {
        search: { title: '여기 뒤지기', note: '두 시간 걸려요. 어둡거나 아즈키가 지쳤으면 덜 찾아요. 더 오래 뒤지려면 말로 하면 돼요.', button: '{here_left <= 0 ? "바닥났어요" : "뒤지기"}', showWhen: 'loc != "대피소" and loc != "관측소" and loc != "호수"' },
        fish_up: { title: '낚시하기', note: '두 시간 걸려요. 어둡거나 아즈키가 지쳤으면 덜 잡혀요.', button: '{left_lake <= 0 ? "오늘은 안 물어요" : "낚시하기"}', showWhen: 'loc == "호수"' },
        go_home: { title: '대피소로 돌아가기', note: `걸어서 ${hm('round(here_min * slow)')} 걸려요.`, button: '돌아가기', showWhen: 'loc != "대피소"' },
        fix_radio: { title: '무전기 고치기', note: '부품 {need_parts}개를 써요. 두 시간 걸려요.', button: '{parts < need_parts ? "부품이 모자라요" : "고치기"}', showWhen: 'loc == "관측소" and radio == "고장"' },
        send_signal: { title: '구조 신호 보내기', note: '신호를 보낸 뒤에도 이야기는 계속돼요.', button: '보내기', showWhen: 'loc == "관측소" and radio == "수리됨"' },
        go_forest: goInfo('숲길', '장작을 주울 수 있어요.'), go_town: goInfo('주택가', '통조림과 땔감이 조금 있어요.'), go_lake: goInfo('호수', '낚시로 생선을 잡아요. 며칠만 지나면 다시 잡혀요.'), go_mall: goInfo('상가', '통조림이 많고 약도 나와요. 건물 안이라 덜 추워요.'), go_station: goInfo('기차역', '무전기 부품이 여기서만 나와요.'), go_obs: goInfo('관측소', '고장 난 무전기가 있어요. 부품은 {parts}/{need_parts}개예요.') } },
    { id: 'map', label: '지도', under: 'out', page: '지도', panel: 'map', note: '갈 수 있는 곳을 살펴봐요. 가는 것은 「갈 곳」에서 골라요.' },
    { id: 'bag', label: '짐', icon: '🎒', note: '가진 물자와 무전기 수리가 얼마나 됐는지 봐요.', sub: '부품 {parts}/{need_parts}',
      template: '<div class="sct-bds"><div class="sct-bd"><h4>물자</h4>' + tr('장작', '{wood}개', '난로에 넣으면 하나에 세 시간 타요') + tr('통조림', '{cans}개', '생선과 합쳐 둘이 하루에 세 개쯤 먹어요') + tr('생선', '{fish}마리', '난로에 구워 먹어요. 아즈키는 그냥도 먹어요') + tr('물', '{bottles}병', '하루에 두 병쯤 마셔요') + tr('약', '{med}개', `체력을 ${N.cure} 올려요`) + tr('부품', '{parts}개', '무전기를 고칠 때 써요')
        + '</div><div class="sct-bd"><h4>산 위의 무전기</h4><div class="sct-tr" style="--c:1fr 90px"><span>모은 부품</span><b class="{parts >= need_parts ? "sct-c-ok" : "sct-c-warn"}">{parts} / {need_parts}</b></div><div class="sct-tr" style="--c:1fr 90px"><span>무전기</span><b>{radio}</b></div></div></div>' },
  ],
};

const spot = (name, x, y, cat, sub, desc) => ({ name, x, y, cat, sub, known: true, desc });
const map = { locVar: 'loc', ratio: 0.8, css: SKIN.MAP, categories: [{ label: '쉼터', color: '#d9803a' }, { label: '뒤질 곳', color: '#5b8fb9' }, { label: '목표', color: '#8a6fb3' }], places: [
  spot('대피소', 24, 74, '쉼터', '난로가 있는 방', '장작 난로와 소파가 있는 방이에요. 불이 있는 동안은 따뜻해요.'),
  spot('숲길', 12, 50, '뒤질 곳', '걸어서 30분', '부러진 가지와 쓰러진 나무가 많아요. 밤사이 조금씩 다시 쌓여요.'),
  spot('주택가', 40, 60, '뒤질 곳', '걸어서 40분', '사람이 떠난 집들이에요. 통조림이 조금 있지만 금세 바닥나요.'),
  spot('호수', 30, 36, '뒤질 곳', '걸어서 50분', '가운데는 얼지 않은 호수예요. 낚시로 생선을 잡을 수 있고, 며칠이면 다시 잡혀요.'),
  spot('상가', 60, 78, '뒤질 곳', '걸어서 1시간 20분', '문 닫은 가게들이에요. 통조림이 많고 약도 나와요. 건물 안이라 덜 추워요.'),
  spot('기차역', 82, 54, '뒤질 곳', '걸어서 2시간 20분', '열차가 멈춰 선 시골 역이에요. 무전기에 쓸 부품이 여기서 나와요.'),
  spot('관측소', 56, 16, '목표', '걸어서 3시간', '산 위의 천문대예요. 고장 난 무전기가 남아 있어요.'),
] };

// ── 그림 · 무대 ───────────────────────────────────────────────────────
const FACES = ['default', 'smile', 'joyful', 'relieved', 'proud', 'curious', 'determined', 'eureka', 'surprised', 'worried', 'nervous', 'scared', 'sad', 'depressed', 'crying_with_eyes_open', 'exhausted', 'sleepy', 'bored', 'confused', 'suspicious', 'annoyed', 'angry', 'guilty', 'embarrassed', 'flustered'];
const assets = { by: 'main', packs: [{ id: 'azki_face', source: '아즈키 감정 (심코어) — 바이오로이드 타이쿤과 같은 그림', format: '<img="{name}">', sep: '.', usage: 'Every time Azuki speaks, put one image on its own line right above her line. Pick the face that fits that line.',
  slots: [{ id: 'who', label: '인물', values: ['azki'] }, { id: 'look', label: '모습', values: ['nude'], fallback: 'nude' }, { id: 'face', label: '표정', values: FACES, fallback: 'default' }] }] };
const az = (f) => `azki.nude.${f}`;
const vn = {
  on: true, layout: 'center', read: 'click', figPct: 90, statusPct: 40, buttonsPct: 10, names: { azki: '아즈키' }, actions: ['go_home', 'sleep'], css: SKIN.STAGE,
  bg: { pattern: 'bg.{place}.{time}.{weather}', placeVar: 'loc', places: { 대피소: 'lounge', 숲길: 'forest_trail', 주택가: 'residential', 호수: 'lake', 상가: 'shopping_arcade', 기차역: 'railway_station', 관측소: 'observatory' },
    times: [{ word: 'night', when: 'hour >= 18 or hour < 7' }, { word: 'evening', when: 'hour >= 16' }, { word: 'day', when: 'true' }], weatherVar: 'weather', weather: { 맑음: 'snow', 흐림: 'snow', 눈: 'snow', 눈보라: 'snow' }, fallback: { time: ['day'], weather: ['snow'] } },   // 맑은 날에도 땅에는 눈 — clear · cloudy 그림은 한여름이다. 눈발은 아래 sky가 눈 오는 날에만
  fx: { breathe: true, enter: true, drift: true, power: 1, mood: { pop: ['surprised', 'eureka', 'joyful'], shake: ['scared', 'angry'], close: ['embarrassed', 'flustered'], sink: ['sad', 'depressed', 'crying_with_eyes_open', 'exhausted'] },
    sound: { se_bounce: ['surprised'], se_happy: ['joyful'], se_idea: ['eureka'], se_anger: ['angry'], se_scare: ['scared'], se_fluster: ['flustered', 'embarrassed'], se_droop: ['depressed', 'guilty'], se_sigh: ['exhausted'], se_tear: ['sad', 'crying_with_eyes_open'] },
    sky: [{ fx: 'snow', when: 'weather == "눈" or weather == "눈보라"' }], indoor: ['대피소', '상가'] },
  // 위에서부터 처음 맞는 곡 — 위급 → 첫날 → 눈보라 → 밤(이틀마다 바꿔) → 맑은 날 나들이 → 겨울
  bgm: [{ name: 'bgm_hard', when: 'warmth < 30 or hp < 40 or az_food < 15' }, { name: 'bgm_start', when: 'elapsed == 0 and hour < 17' }, { name: 'bgm_rain', when: 'weather == "눈보라"' }, { name: 'bgm_night2', when: 'night and (hour < 8 ? elapsed + 1 : elapsed) % 2 == 1' }, { name: 'bgm_night', when: 'night' }, { name: 'bgm_trip', when: 'loc != "대피소" and weather == "맑음"' }, { name: 'bgm_winter' }],
  guide: [
    { img: az('smile'), cue: '대피소', text: '“매니저님, 눈을 뜨셨네요. 저는 아즈키예요. 바깥은 온통 눈이지만, 둘이면 겨울을 날 수 있어요.”' },
    { img: az('default'), cue: '대피소', text: '“매니저님은 추위에 약하시고, 저는 몸에서 늘 열이 나요. 곁에 붙어 계시면 훨씬 덜 추우실 거예요. 대신 저는 금방 배가 고파져서, 굶으면 열도 식어요.”' },
    { img: az('determined'), cue: '숲길', text: '“할 일은 전부 수첩에 적어 뒀어요. 낮에는 「나가기」에서 갈 곳을 고르고, 도착하면 뒤져서 장작과 통조림을 찾아요. 호수에서는 생선도 낚아요. 해가 지면 훨씬 추우니까 그 전에 돌아와요.”' },
    { img: az('curious'), cue: '대피소', text: '“장작 하나는 세 시간을 타요. 난로에서 눈을 녹이면 물 두 병이 나오는데, 불이 한 시간 줄어요. 먹고 마시는 건 「끼니」에 있어요.”' },
    { img: az('sleepy'), cue: '대피소', text: '“밤이 되면 「난로」에서 잠자기를 눌러 주세요. 다음 날 아침 일곱 시가 돼요. 아침까지 탈 만큼 장작을 넣어 두지 않으면 떨면서 깨게 돼요.”' },
    { img: az('proud'), cue: '관측소', text: '“산 위 관측소에 고장 난 무전기가 있어요. 기차역에서 부품을 {need_parts}개 모으면 제가 고칠 수 있어요. 서두르지 않으셔도 괜찮아요.”' },
    { img: az('smile'), cue: '대피소', text: '“‘세 시간 동안 숲을 뒤진다’처럼 말로 하셔도 돼요. 혹시 쓰러지시면 제가 꼭 업고 돌아올게요. 그럼, 무엇부터 할까요?”' },
  ],
};

const statusUI = { mode: 'template', collapsible: false, start: true, panels: true, hidePanelActions: true, actionHint: 'off', changeLog: 'collapsed', customCSS: SKIN.STATUS, template: SKIN.STATUS_HTML, startText: '난로 곁에서 눈을 뜬다. 창밖은 온통 눈이고, 옆에 아즈키가 앉아 있다.', startTemplate: SKIN.START };

// ── AI에게 ────────────────────────────────────────────────────────────
const directives = [
  { id: 'freezing', when: 'warmth < 30', text: '[State] The user is dangerously cold: shaking, numb fingers, slow words. Azuki notices first and wants to get them to a fire.' },
  { id: 'az_fading', when: 'az_food < 30', text: '[State] Azuki has not eaten enough and her inner heat is fading: her hands are only lukewarm and she moves slower. She will not complain, but it shows.' },
  { id: 'stove_out', when: 'loc == "대피소" and fire <= 0', text: '[State] The stove is out. The room is dark and cooling, breath turns white indoors.' },
  { id: 'blizzard', when: 'weather == "눈보라"', text: '[State] A blizzard is raging. Outside there is no visibility and the cold bites several times faster. Azuki advises against going out, but the choice is the user’s.' },
  { id: 'dusk', when: 'loc != "대피소" and sun_left < 2', text: '[State] They are away from the shelter and daylight is gone or nearly gone. Let the failing light press on the scene.' },
  { id: 'fallen', when: 'down_day >= 0', text: '[State] The user collapsed and Azuki carried them back to the shelter. A whole day was lost to sleep. Write the quiet waking by the stove: relief, not death.' },
  { id: 'signal_sent', when: 'radio == "신호 보냄"', text: '[State] The rescue signal was answered: people will come once the snow melts and the road opens. Nobody arrives unless the user steers there. Do not end the story.' },
  { id: 'thaw', when: 'elapsed >= 58', text: '[State] Spring is coming: dripping eaves, dark soil under the snow. Keep the days going with a lighter mood.' },
];
// 시간을 정한 단추(가기 · 뒤지기 · 쉬기 · 잠자기)는 보내는 순간 시계를 옮긴다 → 시계는 time.byAction이 막고, 바깥에 있은 시간 · 수색 칸은 여기서 turn_min으로 닫는다
const FREE = 'turn_min == 0', CALM = 'not touched';
const updater = {
  allow: [
    { id: 'skip_min', maxDelta: 1440 }, { id: 'out_min', maxDelta: 1440, when: FREE }, { id: 'loc' }, { id: 'search_at', when: FREE }, { id: 'search_h', maxDelta: 8, when: FREE },
    { id: 'close' }, { id: 'bond', maxDelta: 2 },
    { id: 'hp', maxGain: 30, maxLoss: 15, when: CALM, mentions: ['다쳤', '다친', '상처', '넘어졌', '넘어진', '붕대', '약을', '화상'] },
    { id: 'wood', maxGain: 0, maxLoss: 4, when: CALM }, { id: 'cans', maxGain: 0, maxLoss: 4, when: CALM }, { id: 'fish', maxGain: 0, maxLoss: 4, when: CALM }, { id: 'bottles', maxGain: 6, maxLoss: 3, when: CALM }, { id: 'med', maxGain: 0, maxLoss: 2, when: CALM },
    { id: 'food', maxGain: 90, maxLoss: 0, when: CALM }, { id: 'water', maxGain: 90, maxLoss: 0, when: CALM }, { id: 'az_food', maxGain: 100, maxLoss: 0, when: CALM }, { id: 'fire', maxGain: 12, maxLoss: 3, when: CALM },
  ],
  contextTurns: 2,
  guide: [
    'Report only what this reply actually shows. The system itself lowers hunger, thirst, body heat, fire and Azuki’s fuel from the time that passed, and it rolls what a search finds. Never lower those for time or cold, and never add wood, cans, fish, medicine or parts because they were found.',
    `TIME: report the clock at which the reply ends. Minutes on foot from the shelter: ${PLACES.map((p) => `${p} ${N.walk[p]}`).join(', ')}. A short talk is 5-20 minutes. If the user names a length ("세 시간 동안"), use it and add the walk.`,
    'PLACE: loc is where they are when the reply ends. If it ends at 대피소, 상가 or 관측소, put the minutes spent in the open air into out_min.',
    'SEARCH: if they searched for supplies, set search_at to that place and search_h to the hours of searching. Fishing at 호수 counts as searching 호수.',
    'Example, starting at the shelter at 08:00: "세 시간 동안 숲을 뒤진다" -> clock 11:30, loc 숲길, search_at 숲길, search_h +3. If the reply also brings them home -> clock 12:00, loc 대피소, out_min +240, search_at 숲길, search_h +3.',
    `USING SUPPLIES in the story: the user eats one can: cans -1, food +${N.eat}. The user drinks one bottle: bottles -1, water +${N.drink}. Azuki eats one can: cans -1, az_food +${N.feed}. Fish: the user (cooked) fish -1, food +${N.eatFish}; Azuki fish -1, az_food +${N.feedFish}. One log on the stove: wood -1, fire +${N.log}. Melting snow on the stove: bottles +2, fire -1. Medicine: med -1, hp +${N.cure}.`,
    'Lines marked "(장부 반영 끝)" or "시스템이 셌다" are already counted. Do not report them again, in this turn or later.',
    'close: true if they stay side by side for warmth, false if they clearly keep apart. bond: +1 or +2 only for a moment of real trust, -1 or -2 for a real hurt.',
  ].join('\n'),
};
const promptState = {
  includeEvents: true,
  template: [
    '[State — {date} {clock}, {weather}, {temp}°C, {night ? "dark outside" : "daylight"}]',
    'Place: {loc}{loc == "대피소" ? "" : " (walk to the shelter: " + round(here_min * slow) + " min)"}{here_left > 0 ? " | still things to find here" : ""}{LOOTED}'.replace('{LOOTED}', '{loc != "대피소" and loc != "관측소" and here_left <= 0 ? " | nothing left to find here" : ""}'),
    'User (0-100): body heat {round(warmth)}, fullness {round(food)}, hydration {round(water)}, health {round(hp)}',
    'Azuki (0-100): fuel {round(az_food)}, stamina {round(az_stam)}, trust {bond} — {bond >= 80 ? "speaks her own wishes freely, as family would" : (bond >= 50 ? "relaxed, small jokes, shares worries" : "dutiful and careful, still learning the user")}{close ? " | staying close, sharing warmth" : " | keeping a little apart"}',
    'Stove at the shelter: {fire <= 0 ? "out" : fire_left + " h of fire left"}',
    'Supplies: firewood {wood}, cans {cans}, fish {fish}, water {bottles}, medicine {med}, radio parts {parts}/{need_parts} | Radio at 관측소: {radio}',
    '{got_new ? "지난 수색(" + got_at + ")에서 나온 것: " + got_say + " — already in the pack. If the reply so far has not shown it, show them finding exactly this." : ""}',
  ].join('\n'),
  systemGuide: [
    'A quiet survival story for two in a world that stopped under snow. Lonely and hushed outside, warm beside the stove. The enemies are cold, hunger and the hour of sunset. No combat.',
    'USER: a human, weak to cold. Never write their words, choices or feelings for them.',
    'Closeness here means trust and shared heat: back to back, one blanket, a hand held on the way home. No sexual content. Azuki going without clothes is ordinary to both (her body heat gets trapped): do not describe her body or remark on it.',
    'They are alone. Other people exist only as traces: a note, a footprint, a voice in static.',
    'The system owns all numbers. Do not write gauge values. Do not invent how many things a search turned up — if the state says what was found, use exactly that; if not, name only what kind of things and let the notebook (수첩) count them. The user carries a small paper notebook; there are no tablets or phones.',
    'Finish the scene the user asked for and stop there; the user decides when to move on. After a search stay at that place unless the user says to go back. They never sleep in the open: at nightfall outdoors Azuki presses to get under a roof. If the user collapses, Azuki carries them home; nobody dies and the story never ends by itself.',
    'Write in Korean, in short paragraphs. Put every spoken line on its own line in “ ”.',
  ].join('\n'),
};

const schema = {
  simcore: '0.1', meta: { name: '눈 속의 난로', author: '제작자' },
  time: { start: '2071-01-06 08:00', advance: 'explicit', byAction: true, calendar: 'gregorian', expose: ['date', 'clock', 'weekday', 'hour', 'minute', 'elapsed'], format: { date: 'M월 D일', clock: 'HH:mm' } },
  vars, derived, rules: { onTurn, events, randomEvents }, directives, actions, updater, promptState, statusUI, party, map, assets, vn, setup: {},
};
module.exports = { schema, N };
if (require.main === module) {
  const out = path.join(__dirname, '설원-스키마.json');
  if (require('./test-snow')(schema)) { fs.writeFileSync(out, JSON.stringify(schema, null, 1) + '\n'); console.log(`\n저장: 설원-스키마.json (${(fs.statSync(out).size / 1024).toFixed(1)}KB)`); }
  else { console.log('\n❗ 저장하지 않는다'); process.exit(1); }
}
