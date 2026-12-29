'use strict';
// 🚀 행성 여행 — 2부의 둘째 단계. 다섯 곳 · 뱃삯 · 그곳의 밤 · 여행 수첩. schema.js가 부른다. 설계: docs/design-바이오로이드-행성-시장.md §5, 숫자는 numbers.js의 voyage
//
// - 점유율의 첫 목표를 채운 지역에 간다. 월~토 정오 전에, 한 주에 한 번. 한 사람에서 세 사람까지 골라서, 또는 다 같이. 간 사람은 그날 일을 쉰다(지난 하루 '여행').
// - 데려간 식구가 셋까지면 하루 마감을 누를 때 그곳의 밤이 먼저 온다(끼어들기). 한 번 더 누르면 밤배로 돌아와 이튿날 아침 숙소에서 깬다. 그보다 많으면 한 번에 돌아온다.
// - 오르는 것과 밤은 고른 방법이 아니라 간 사람 수(vy_num)로 정한다 — 식구가 둘셋인 판에서 '다 같이'가 골라 간 것보다 못하지 않게. 둘만의 일(약속 · 질투)은 한 사람만 데려갔을 때다.
// - 다른 행성은 여행 단추로만 열린다. 여행 중에는 장소를 아무도 못 옮긴다(schema.js의 updater) — 그곳에도 광장과 숙소와 창고가 있어 정제소의 것과 헷갈린다. 먼저 돌아오는 것도 단추로 한다.
// - 안 가도 손해는 없다. 글은 무슨 일이 있었는지만 적는다 — 대사와 매니저의 반응은 이야기의 몫이다(date.js와 같다).
// - 지역과 회사의 이름은 planet.js의 REGIONS, 여기는 그 지역에서 내리는 곳. at은 장소 변수의 값이라 하던 판이 있으면 바꾸지 않는다.
const T = require('./numbers'), { COMPANY } = require('./story'), { REGIONS, STEP, HALF, won3 } = require('./planet'), V = T.voyage, Q = JSON.stringify;
const EMPTY = '비움', ALL = '다 같이', TRIP = '여행';
const batchim = (s) => (s.charCodeAt(s.length - 1) - 0xac00) % 28 > 0, wa = (s) => s + (batchim(s) ? '과' : '와'), won = (n) => n.toLocaleString('en-US');

// at 내리는 곳, w 배경 그림 낱말(bg.<w>.<시간>.clear), map 여행 지도에서 그 행성의 가운데와 반지름(%) — 그림 map_planets를 재서 적었다
// see 어떤 곳인가, dusk 그곳의 밤, tales 거기서 있는 일 셋(하나를 굴린다. 둘이 가도 다 같이 가도 맞는 말로, 날씨 · 계절 · 시각과 어긋날 말은 빼고)
const SPOTS = {
  veldra: { at: '벨드라 교역소', w: 'veldra_south', map: [13.2, 67.2, 6.6, 11.8],
    see: '벨드라 남쪽의 큰 교역소 앞마당이다. 나무로 짠 곡물 저장고가 줄지어 서 있고, 그 뒤로 밀밭이 지평선까지 이어진다. 밀브룩보다 넓고 휑하다.', dusk: '마당의 등 몇 개와 창고의 창 하나에만 불이 들어오고, 고리 행성이 밀밭 위로 크게 떠 있다.',
    tales: ['저장고 꼭대기의 난간에 올라 밀브룩이 어느 쪽인지 찾아봤다.', '낡은 트럭의 시동이 안 걸려 다 같이 뒤에서 밀어 줬다.', '교역소 사람이 정제소의 병을 알아보고 말을 걸어왔다.'] },
  ring: { at: '정거장 전망 복도', w: 'ring_station', map: [29.3, 35.4, 9.8, 17.3],
    see: '고리 행성 곁에 떠 있는 낡은 정거장의 긴 전망 복도다. 한쪽 벽이 통째로 창이라 고리 행성과 부두에 묶인 화물선이 보이고, 긴 의자에서 뱃사람들이 배를 기다린다.', dusk: '천장의 등이 꺼지고 바닥의 작은 등만 남는다. 창밖의 고리 행성이 복도를 희미하게 비춘다.',
    tales: ['고리가 어느 쪽으로 도는지를 두고 내기를 했다.', '배를 기다리던 뱃사람이 먼 항로의 이야기를 들려줬다.', '바닥이 낮게 울릴 때마다 창밖에 배가 한 척씩 들어왔다.'] },
  torva: { at: '토르바 돔 광장', w: 'torva', map: [45.3, 69.1, 5.5, 9.8],
    see: '광산 위성의 유리 돔 안에 있는 마을 광장이다. 붉은 벽돌집이 다닥다닥 붙어 있고, 큰 바퀴가 달린 승강기 탑이 그 위로 솟았다. 돔 밖은 붉은 벼랑과 검은 하늘이다.', dusk: '돔의 조명이 꺼지고 집집의 창과 줄에 매단 작은 등에 불이 들어온다. 유리 너머로 별이 또렷하다.',
    tales: ['몸이 가벼워 한 걸음이 두 걸음처럼 나갔다.', '교대를 마친 광부들이 정제소의 병을 들어 보이며 알은체를 했다.', '창가의 화분에 물을 주던 할머니가 꽃 한 송이를 꺾어 줬다.'] },
  linea: { at: '리네아 산책로', w: 'linea', map: [61.1, 35.7, 7.5, 13.3],
    see: '바다뿐인 휴양 행성의 물가 산책로다. 물 위에 둥근 지붕의 손님 집들이 떠 있고, 얕은 물은 바닥의 모래가 비칠 만큼 맑다.', dusk: '달 둘이 잔잔한 바다에 뜨고 산책로를 따라 등이 켜진다. 물 위의 집마다 불빛이 번진다.',
    tales: ['신을 벗어 들고 얕은 물을 따라 걸었다.', '이름 모를 물고기가 발목 사이로 자꾸 지나갔다.', '손님 집의 식탁에 오른 정제소의 작은 병을 찾아냈다.'] },
  core: { at: '코어 월드 상점 거리', w: 'core_world', map: [83.6, 66.4, 6.6, 11.8],
    see: `도시가 행성을 통째로 덮은 곳의 상점 거리다. 유리 탑 사이로 구름다리가 겹겹이 걸려 있고, 길 건너에는 ${COMPANY}의 푸른 본사가 서 있다.`, dusk: '가게마다 금빛 불이 켜지고, 까마득한 위로 작은 배들의 불빛이 줄지어 흐른다.',
    tales: ['진열장의 값표를 읽다가 서로 얼굴만 봤다.', '고개를 젖히고 탑의 꼭대기를 찾다가 길을 잃을 뻔했다.', '맞은편 본사에서 나온 사람이 정제소의 가게로 들어가는 것을 봤다.'] },
};
const PLACES = REGIONS.map((r) => ({ ...r, ...SPOTS[r.id], fare: V.fare[r.id], n: `vs_${r.id}`, memo: `vd_${r.id}`, can: `${r.sh} >= ${STEP}` }));

/** 여행 온 사람들 가운데 있는가 — x는 이름이 나오는 식 */
const aboard = (x) => `(vy_with == ${Q(ALL)} or vy_with == ${x} or vy_with2 == ${x} or vy_with3 == ${x})`;
/** 오늘 여행을 간 사람인가 — 하루 마감과 다른 모듈(folk · bond · work)이 읽는다 */
const gone = (p) => `(vy_day != "" and ${aboard(Q(p.name))} and ${p.id}_down == 0 and not ${p.id}_tank)`;
/** 지금 매니저와 같은 곳에 있을 수 있는 사람 — 여행 중이면 같이 간 사람뿐 */
const near = (p) => `(vy_on == "" or ${gone(p)})`;

/** @param h { people, int, Q1, SUN, folk 식구 사이의 사건(folk.js) — 누구와 따로 나갔는지와 약속을 거기서 센다, lit: { led, board, boards } } */
function buildVoyage({ people, int, Q1, SUN, folk, lit }) {
  const { board, boards } = lit, set = (id, expr) => ({ set: id, expr: String(expr) }), text = (id, label) => ({ id, label, type: 'text', init: '', maxLength: 80, ...Q1 }), bool = (id, label) => ({ id, label, type: 'bool', init: false, ...Q1 });
  const by = (x, rows, other) => rows.reduceRight((rest, [name, e]) => `(${x} == ${Q(name)} ? ${e} : ${rest})`, String(other)), at = (x, f, other = '""') => by(x, PLACES.map((p) => [p.name, f(p)]), other);
  const well = (p) => `(${p.id}_in and ${p.id}_down == 0 and not ${p.id}_tank)`, picked = (x) => `(vy_who == ${x} or vy_p2 == ${x} or vy_p3 == ${x})`, goes = (p) => `(${well(p)} and (vy_who == ${Q(ALL)} or ${picked(Q(p.name))}))`, sum = (l) => l.map((x) => `(${x} ? 1 : 0)`).join(' + ');
  // 골라 가서 남은 식구가 있나(셋뿐인 판에서 셋을 다 고르면 없다), 그곳의 밤을 보내나. tier 사람 수로 정하는 것 셋 — 한 사람 · 셋까지 · 그보다 많이
  const chose = `vy_with != ${Q(ALL)} and vy_num < joined`, late = `vy_num <= ${V.few.upto}`, solo = `(vy_who != ${Q(EMPTY)} and vy_who != ${Q(ALL)})`, tier = (n, [a, b, c]) => `(${n} <= 1 ? ${a} : (${n} <= ${V.few.upto} ? ${b} : ${c}))`, TIERS = [V.two, V.few, V.all];
  const list = (a, b, c) => `${a} + (${b} != "" ? " · " + ${b} : "") + (${c} != "" ? " · " + ${c} : "")`, last = `(vy_with3 != "" ? vy_with3 : (vy_with2 != "" ? vy_with2 : vy_with))`;
  const minutes = (h) => `${h} * 60 - hour * 60 - minute`, names = (f) => PLACES.map((p, i) => `(${f(p)} ? ${i ? `(${PLACES.slice(0, i).map(f).join(' or ')} ? " · " : "") + ` : ''}${Q(p.name)} : "")`).join(' + ');

  const vars = [
    { id: 'vy_who', label: '여행 — 누구와', type: 'enum', enum: [EMPTY, ALL, ...people.map((p) => p.name)], init: EMPTY, ...Q1 },
    ...[['vy_who2', '또 누구와'], ['vy_who3', '한 사람 더']].map(([id, label]) => ({ id, label: `여행 — ${label}`, type: 'enum', enum: [EMPTY, ...people.map((p) => p.name)], init: EMPTY, ...Q1 })),
    { id: 'vy_to', label: '여행 — 어디로', type: 'enum', enum: PLACES.map((p) => p.name), init: PLACES[0].name, ...Q1 },
    // vy_on 지금 와 있는 지역, vy_day 오늘 간 지역(먼저 돌아와도 그날은 남는다), vy_went 어제 간 지역. vy_with '다 같이'이거나 데려간 사람, 더 있으면 with2 · with3, vy_num 데려간 사람 수
    text('vy_on', '여행 중인 지역'), text('vy_day', '오늘 여행한 지역'), text('vy_went', '어제 여행한 지역'), text('vy_with', '여행을 같이 간 사람'), text('vy_with2', '여행을 같이 간 둘째'), text('vy_with3', '여행을 같이 간 셋째'), int('vy_num', '여행에 데려간 식구 수', 1, 0, 99, Q1),
    bool('vy_new', '여행의 첫 장면'), bool('vy_dark', '그곳의 밤을 맞음'), bool('vy_first', '처음 가는 지역'), bool('vy_week', '이번 주에 여행함'), bool('vy_back', '여행에서 돌아온 아침'), int('vy_no', '여행에서 있는 일', 1, 1, 3, Q1), int('voyages', '여행한 날', 0, 0, 9999, Q1),
    ...PLACES.flatMap((p) => [int(p.n, `${p.name}에 간 횟수`, 0, 0, 999, Q1), text(p.memo, `${p.name} 도장`)]),
  ];

  const derived = [
    { id: 'vy_n', label: '여행을 갈 수 있는 식구 수', expr: sum(people.map(well)), format: '{v}명' },
    // 고른 둘째와 셋째 — 앞 칸이 비었거나 다 같이면 뒤 칸은 안 센다(칸도 안 보인다)
    { id: 'vy_p2', label: '여행을 갈 둘째', expr: `${solo} and vy_who2 != ${Q(EMPTY)} ? vy_who2 : ""` }, { id: 'vy_p3', label: '여행을 갈 셋째', expr: `vy_p2 != "" and vy_who3 != ${Q(EMPTY)} ? vy_who3 : ""` },
    { id: 'vy_count', label: '여행을 갈 식구 수', expr: sum(people.map(goes)), format: '{v}명' }, { id: 'vy_pick', label: '여행을 갈 사람', expr: `vy_who == ${Q(EMPTY)} ? "" : ${list('vy_who', 'vy_p2', 'vy_p3')}` },
    { id: 'vy_gain', label: '여행에서 오르는 것', expr: tier('vy_count', TIERS.map((t, i) => Q(`${i ? '모두 ' : ''}기분 +${t.mood} · 친밀도 +${t.int}${i < 2 ? ', 그곳의 밤까지' : ''}`))) },
    { id: 'vy_cost', label: '뱃삯', expr: `${at('vy_to', (p) => p.fare, 0)} * (1 + max(1, vy_count))`, format: '{v}cr' },
    { id: 'vy_names', label: '여행을 같이 간 사람들', expr: `vy_with == ${Q(ALL)} ? ${Q(ALL)} : ${list('vy_with', 'vy_with2', 'vy_with3')} + ${by(last, people.map((p) => [p.name, Q(wa(p.name).slice(-1))]), '""')}` },
    { id: 'vy_along', label: '누구와 온 여행인가', expr: `vy_with == ${Q(ALL)} ? "정제소 식구들과 다 같이" : vy_names + (vy_num <= 1 ? " 단둘이" : (vy_num == 2 ? " 셋이서" : " 넷이서"))` },
    { id: 'vy_been', label: '다녀온 지역', expr: names((p) => `${p.n} > 0`) },
    { id: 'vy_stamps', label: '여행 수첩의 도장', expr: sum(PLACES.map((p) => `${p.n} > 0`)) },
    { id: 'vy_next', label: '갈 수 있는데 아직 안 가 본 지역', expr: PLACES.reduceRight((rest, p) => `(${p.can} and ${p.n} == 0 ? ${Q(p.name)} : ${rest})`, '""') },
    { id: 'vy_mood', label: '여행 기분', expr: `${tier('vy_num', TIERS.map((t) => t.mood))} + (vy_first ? ${V.first} : 0)` },
    { id: 'vy_tale', label: '여행에서 있은 일', expr: at('vy_day', (p) => { const [a, b, c] = p.tales.map(Q); return `(vy_no == 1 ? ${a} : (vy_no == 2 ? ${b} : ${c}))`; }) },
    // 못 떠나는 까닭 — 비어 있으면 떠날 수 있다. 앞의 것은 오늘의 사정, 뒤의 것은 고른 것의 사정
    { id: 'vy_why', label: '여행을 못 가는 까닭', expr: [
      ['vy_on != ""', '"지금 " + vy_on + "에 와 있다"'], ['vy_day != "" or vy_week', '"이번 주에는 이미 다녀왔다. 배편은 한 주에 한 번이다"'], [SUN, '"일요일은 장이 서는 날이라 자리를 못 비운다"'],
      ['fest or day_kind == "festival"', '"오늘은 밀브룩에 축제가 있다"'], ['party_due or ye_due', '"오늘 저녁에는 휴게실에 다 같이 모이기로 했다"'], ['my_due', '"오늘은 어쩐지 식구들이 못 가게 붙잡는다"'],
      ['snow_shut', '"눈에 길이 막혔다"'], ['storm_on', '"폭우라 배가 안 뜬다"'], ['cast_on', '"방송 중이다"'], ['date_day != ""', '"오늘은 데이트를 다녀왔다"'], ['pair_day != ""', '"오늘 일을 벌써 시작했다"'], ['away', '"정제소로 돌아가야 한다"'],
      [`hour >= ${V.until} or hour < 5`, `"너무 늦었다. 배는 정오 전에 뜬다"`], ['relief_owed > 0', '"협동조합에 진 외상부터 갚는다"'],
      [`vy_who == ${Q(EMPTY)}`, '"누구와 갈지 고른다"'], ['vy_p2 != "" and (vy_p2 == vy_who or vy_p2 == vy_p3 or vy_p3 == vy_who)', '"같은 사람을 두 번 골랐다"'], ['bond_ask != "" and (vy_count > 1 or bond_ask != vy_who)', '"다음 입력은 " + bond_ask + "의 이야기다"'], [`not ${at('vy_to', (p) => `(${p.can})`, 'false')}`, `"점유율 ${STEP / HALF}%를 채운 곳부터 갈 수 있다"`],
      [`vy_who == ${Q(ALL)} and vy_n < 2`, '"갈 수 있는 식구가 둘은 되어야 다 같이 간다"'], [people.map((p) => `(${picked(Q(p.name))} and not ${well(p)})`).join(' or '), people.reduceRight((rest, p) => `(${picked(Q(p.name))} and not ${well(p)} ? ${Q(`${p.name}${batchim(p.name) ? '은' : '는'} 쉬어야 한다`)} : ${rest})`, '""')], ['credits < vy_cost', '"뱃삯이 모자란다"'],
    ].reduceRight((rest, [when, say]) => `(${when} ? ${say} : ${rest})`, '""') },
  ];

  const actions = [{
    id: 'vy_go', label: '🚀 여행 떠나기', mode: 'oneshot', when: 'vy_why == ""', inject: '[여행] 협동조합의 화물선을 얻어 타고 정제소를 떠났다 — 누구와 어디에 닿았는지는 [여행 중]에 적힌 대로다. 배에서 내려 그곳을 처음 둘러보는 장면부터 쓴다.',
    effects: [
      ...people.map((p) => set(`${p.id}_int`, `${goes(p)} ? min(${T.bond.top}, ${p.id}_int + ${tier('vy_count', TIERS.map((t) => t.int))}) : ${p.id}_int`)),
      ...folk.out('(vy_count == 1 ? vy_who : "")', 'vy_to', 'vy_count == 1'),   // 약속과 질투는 단둘이 간 것만
      set('credits', 'credits - vy_cost'), set('wk_etc', 'wk_etc - vy_cost'),
      set('vy_first', at('vy_to', (p) => `(${p.n} == 0)`, 'false')),
      ...PLACES.flatMap((p) => [set(p.memo, `vy_to == ${Q(p.name)} and ${p.n} == 0 ? year + "년 " + month + "월 " + dom + "일 · " + vy_pick : ${p.memo}`), set(p.n, `${p.n} + (vy_to == ${Q(p.name)} ? 1 : 0)`)]),
      set('voyages', 'voyages + 1'), set('vy_no', 'rand(1, 3)'), set('vy_new', 'true'), set('vy_dark', 'false'), set('vy_week', 'true'),
      set('free_who', `free_who != "" and (vy_who == ${Q(ALL)} or ${picked('free_who')}) ? "" : free_who`),   // 오늘 스스로 방송을 켜겠다던 사람이 같이 가면 방송은 없다
      set('vy_num', 'vy_count'), set('vy_with2', 'vy_p2'), set('vy_with3', 'vy_p3'), set('vy_with', 'vy_who'), set('vy_day', 'vy_to'), set('vy_on', 'vy_to'), set('location', at('vy_to', (p) => Q(p.at), 'location')), set('skip_min', `max(0, ${minutes(V.arrive)})`), ...['vy_who', 'vy_who2', 'vy_who3'].map((id) => set(id, Q(EMPTY))),   // 다음에 또 고른다 — 큰돈이 드는 단추라 눌러 둔 채로 두지 않는다
    ],
  }, {
    // 장소를 못 옮기는 동안 유저가 먼저 돌아가고 싶을 때
    id: 'vy_home', label: '🛬 먼저 돌아오기', mode: 'oneshot', when: 'vy_on != ""', inject: '[귀환] 저녁 배를 타고 먼저 돌아왔다 — 배에서 내려 정제소의 진입로로 걸어 들어오는 장면부터 쓴다.',
    effects: [set('vy_on', '""'), set('vy_dark', 'false'), set('location', '"진입로"'), set('skip_min', `hour >= 5 and hour < ${V.home} ? ${minutes(V.home)} : 0`)],
  }];

  // 하루 마감에 끼어든다 — 데려간 사람이 셋까지고, 아직 밤이 안 깊었으면 그곳의 밤부터. 한 번만
  const detours = [{
    when: `vy_on != "" and ${late} and not vy_dark and hour >= 5 and hour < ${V.night}`, effects: [set('vy_dark', 'true'), set('skip_min', minutes(V.night))],
    inject: '[여행지의 밤] 밤배가 뜨기까지 아직 시간이 남았다. 낮에 온 그곳이 밤이 됐다 — 어떤 밤인지는 [여행 중]에 적힌 대로다. {vy_num <= 1 ? "둘이" : "같이 온 사람들과"} 그 밤을 보내는 장면을 쓴다. 배에 오르거나 아침으로 넘기지 마라.',
  }];

  // 첫 장면에서만 하는 말을 거둔다. 사건으로 만들지 않는다 — 빨리 가기가 돌아온 아침에서 멈춘다(folk.js의 kin_news와 같다)
  const onTurn = [set('vy_new', 'false'), set('vy_back', 'false')];
  const events = [
    { id: 'vy_end', when: `vy_on != "" and not (${PLACES.map((p) => `location == ${Q(p.at)}`).join(' or ')})`, effects: [set('vy_on', '""'), set('vy_dark', 'false')] },   // 다른 것이 장소를 옮겼으면 여행도 끝이다
  ];

  const spot = (p) => p.spots.slice(0, -1).reduceRight((rest, s, i) => `(${p.br} <= ${i + 1} ? ${Q(s)} : ${rest})`, Q(p.spots.at(-1)));
  const directives = [
    { id: 'voyaging', when: 'vy_on != ""', text: `[여행 중] 매니저는 {vy_along} {vy_on}에 와 있다. 지금 있는 곳은 {location} — {${at('vy_on', (p) => Q(p.see))}} {vy_new ? "여기서 있는 일: " + vy_tale + " " : ""}{hour >= 20 or hour < 5 ? ${at('vy_on', (p) => Q(`${p.dusk} `))} : ""}정제소의 지점도 이곳에 있다({${at('vy_on', spot)}}). {${chose} ? "다른 식구는 정제소에서 평소대로 일하고 있어 이 자리에 없다." : "같이 온 사람은 현황에 여행 중이라고 적힌 식구뿐이다."} 뱃삯은 장부에서 이미 빠졌다. 현황의 날씨는 밀브룩의 것이니 여기서는 쓰지 않는다. 돌아가는 배는 밤에 뜬다. 언제 돌아갈지는 유저가 정하니 그때까지 이곳의 장면에 머문다.` },
    { id: 'voyage_back', when: 'vy_back', text: `[돌아온 아침] 어젯밤 {vy_went}에서 밤배를 타고 돌아와, 잠든 사이에 정제소에 닿았다. 어제는 {vy_along} 다녀온 여행이었다.{${chose} ? " 남아 있던 식구들은 어땠는지 듣고 싶어 한다." : ""} 아침 장면은 숙소에서 시작한다.` },
  ];

  /** 하루 마감의 끝 — 밤배로 돌아온다 */
  const NIGHT = [set('vy_went', 'vy_day'), set('vy_back', 'vy_on != ""'), ...['vy_on', 'vy_day'].map((id) => set(id, '""')), ...['vy_new', 'vy_dark', 'vy_first'].map((id) => set(id, 'false')), set('vy_week', `${SUN} ? false : vy_week`)];

  // 📷 이튿날 아침의 사진 한 장 — 밤을 맞았으면 밤 그림. 같이 간 사람이 선다
  const paper = {
    id: 'voyage_photo', look: 'photo', after: ['sleep'], when: 'was_vy_day != ""', title: '{was_vy_day}', sub: `{was_month}월 {was_dom}일 · {vy_names}`, note: '{was_vy_tale}',
    photo: { bg: `{was_vy_dark ? ${at('was_vy_day', (p) => Q(`bg.${p.w}.night.clear`))} : ${at('was_vy_day', (p) => Q(`bg.${p.w}.day.clear`))}}`, people: people.filter((p) => p.eyes).map((p) => { const [no, [x, y]] = Object.entries(p.eyes).at(-1); return { img: `${p.key}.${p.outfit}.smile.${no}`, x, y, when: `${p.id}_did == ${Q(TRIP)}`, by: `${p.id}_bond * 1000 + ${p.id}_int` }; }) },
  };

  // ── 태블릿 ── 여행 수첩(도장 다섯) → 누구와 · 어디로 → 떠나기
  const stamp = (p) => `<div class="vy-s vy-${p.id} {${p.n} > 0 ? "vy-on" : (${p.can} ? "" : "vy-off")}"><i>${p.icon}</i><b>${p.name}</b><small>{${p.n} > 0 ? ${p.memo} + (${p.n} > 1 ? " · " + ${p.n} + "번" : "") : (${p.can} ? "아직 안 가 봤다" : ${Q(`🔒 점유율 ${STEP / HALF}%부터`)})}</small></div>`;
  // 칸마다 고를 수 있는 식구 — others는 다른 칸(거기 이미 앉은 사람은 잠근다)
  const mates = (others) => Object.fromEntries(people.map((p) => { const used = others.map((v) => `${v} == ${Q(p.name)}`).join(' or '); return [p.name, { note: `{today_${p.id} == "" ? "" : "오늘 " + today_${p.id} + " · "}기분 {${p.id}_mood}`, when: `${well(p)} and not (${used})`, lock: `{not ${p.id}_in ? "아직 깨어나지 않았다" : (${used} ? "이미 골랐다" : "쉬어야 한다")}` }]; }));
  const tab = {
    id: 'voyage', under: 'planet', label: '여행', icon: '🚀', when: 'pl_on', view: 'board', top: true,
    note: `점유율 ${STEP / HALF}%를 채운 곳이면 갈 수 있다. 월~토 정오 전에, 한 주에 한 번. 간 사람은 그날 일을 쉰다. 데려간 식구가 셋까지면 그곳에서 밤까지 보내고 밤배로 돌아온다. 안 가도 손해는 없다.`,
    template: boards(board('🎫 여행 수첩 — {vy_stamps} / ' + PLACES.length, `<div class="vy-book">${PLACES.map(stamp).join('')}</div>`)),
    slots: [
      { var: 'vy_who', label: '누구와', keep: true, showWhen: 'vy_on == ""', say: `{vy_who == ${Q(EMPTY)} ? "한 사람에서 세 사람까지 골라서, 또는 다 같이" : vy_gain}`,
        choices: { [ALL]: { note: '갈 수 있는 식구 {vy_n}명 — 모두 오늘 일을 쉰다', when: 'vy_n >= 2', lock: '갈 수 있는 식구가 둘은 되어야 한다' }, ...mates(['vy_p2', 'vy_p3']) } },
      { var: 'vy_who2', label: '또 누구와', showWhen: `vy_on == "" and ${solo} and (vy_n >= 2 or vy_p2 != "")`, say: '{vy_p2 == "" ? "비워 두면 둘이서 간다" : (vy_p3 == "" ? "셋이서 간다" : "넷이서 간다")}', choices: mates(['vy_who', 'vy_p3']) },
      { var: 'vy_who3', label: '한 사람 더', showWhen: 'vy_on == "" and vy_p2 != "" and (vy_n >= 3 or vy_p3 != "")', say: '{vy_p3 == "" ? "비워 두면 셋이서 간다" : "넷이서 간다"}', choices: mates(['vy_who', 'vy_p2']) },
      { var: 'vy_to', label: '어디로', keep: true, showWhen: 'vy_on == ""', say: `한 사람 왕복 {${won3(at('vy_to', (p) => p.fare, 0))}}cr{${at('vy_to', (p) => `(${p.n} == 0)`, 'false')} ? " · 처음이라 기분 +${V.first} 더" : ""}`,
        choices: Object.fromEntries(PLACES.map((p) => [p.name, { note: `${p.at} · 한 사람 왕복 ${won(p.fare)}cr{${p.n} == 0 ? " · 처음이면 기분 +${V.first} 더" : " · " + ${p.n} + "번 다녀왔다"}`, when: p.can, lock: `점유율 ${STEP / HALF}%부터` }])) },
    ],
    actions: actions.map((a) => a.id),
    actionInfo: {
      vy_go: { title: `🚀 {vy_who == ${Q(EMPTY)} ? "행성 여행" : vy_pick + " → " + vy_to}`, note: `{vy_why != "" ? vy_why : "다음 입력에 떠난다. 매니저까지 " + ${won3('vy_cost')} + "cr" + (spare_cash < vy_cost ? " · ⚠ 다녀오면 이번 주 낼 돈이 모자란다" : "")}`, button: '{vy_why != "" ? "떠나기" : ' + won3('vy_cost') + ' + "cr에 떠나기"}', showWhen: 'vy_on == ""' },
      vy_home: { title: '🛬 {vy_on}', note: '하루 마감을 누르면 밤배로 돌아온다. 그 전에 돌아오고 싶으면 여기서 — 다음 입력에 정제소의 저녁으로 온다. 뱃삯은 안 돌려준다', button: '먼저 돌아오기', showWhen: 'vy_on != ""' },
    },
  };

  // 🗺️ 여행 지도 — 지도의 셋째 장. 그림이 뒤에 깔리고 행성마다 둥근 칸이 앉는다. 장소가 아니라 구역(zones)으로 적는 것은, 장소는 고를 때마다 그곳의 배경 그림이 지도를 덮기 때문이다(map.placeBg)
  const sheet = {
    id: 'planets', label: '행성', ratio: 0.563, bg: 'map_planets', fog: true, bgAlways: true, note: '정제소 물건이 닿는 곳. 여행은 행성 앱에서 떠난다.',
    zones: PLACES.map((p) => { const [x, y, rx, ry] = p.map, m = 0.8; return { label: p.at, x: Math.round((x - rx - m) * 10) / 10, y: Math.round((y - ry - m * 1.78) * 10) / 10, w: Math.round((rx + m) * 20) / 10, h: Math.round((ry + m * 1.78) * 20) / 10, known: p.on, desc: `${p.name}. ${p.see} 한 사람 왕복 ${won(p.fare)}cr.` }; }),
    exits: [{ label: '정제소', dir: 'w', at: 14, to: 'main' }],
  };
  const map = { exits: [{ label: '다른 행성', dir: 'e', at: 76, known: 'pl_on', to: sheet.id }], routes: [{ color: '#c58af0', path: ['하역장', '다른 행성'] }], sheets: [sheet] };

  return {
    vars, derived, actions, detours, onTurn, events, directives, NIGHT, paper, tab, map,
    todo: [
      { when: 'vy_on != ""', text: `🚀 {vy_on}에 와 있다 — 하루를 마치면 {${late} and not vy_dark and hour < ${V.night} ? "그곳의 밤부터 보낸다" : "밤배로 돌아온다"}`, tab: 'voyage', tone: 'ok' },
      { when: `weekday == "월" and hour >= 5 and hour < ${V.until} and vy_next != "" and vy_day == "" and spare_cash >= 2 * ${at('vy_next', (p) => p.fare, 0)}`, text: `🚀 {vy_next}에 아직 안 가 봤다 — 둘이 {${won3(`2 * ${at('vy_next', (p) => p.fare, 0)}`)}}cr`, tab: 'voyage', tone: 'ok' },   // 월요일에만 — 날마다 조르지 않는다
    ],
    notices: [{ id: 'vy_open', room: 'coop', when: PLACES.map((p) => `(${p.can})`).join(' or '), go: 'voyage', title: '빈자리가 있습니다', text: `물건을 싣고 가는 배에 사람도 탈 수 있습니다. 정제소 물건이 자리를 잡은 곳이면 어디든 모셔다드립니다. 벨드라 안이면 한 사람 왕복 ${won(PLACES[0].fare)}cr입니다.` }],
    /** 오늘 일 · 지난 하루의 글 */
    now: (p, rest) => `(${gone(p)} ? (vy_on != "" ? "여행 중 — " : "여행을 다녀옴 — ") + vy_day : ${rest})`, said: (p, rest) => `(${p.id}_did == ${Q(TRIP)} ? " · " + vy_went : ${rest})`,
    feats: { trips: 'voyages', stamps: 'vy_stamps', all: PLACES.length },
  };
}

module.exports = { buildVoyage, PLACES, SPOTS, ALL, EMPTY, TRIP, aboard, gone, near };
