'use strict';
// 💐 데이트와 찾아오기 — 인연(bond.js)의 단계가 여는 것들. schema.js가 부른다. 설계: docs/design-바이오로이드-인연.md §3 ②, 숫자는 numbers.js의 date · visit
//
// - 데이트: 친애부터. 태블릿 [나들이]에서 누구와 · 어디로를 고르고 [떠나기]를 건다 → 다음 입력에 그곳으로 간다. 그 사람이 일을 안 하는 날(쉬는 날 · 휴일 · 일요일)에, 한 사람이 한 주에 한 번.
//   돌아오면(정제소 안으로 옮기거나 하루를 마치면) 끝난다. 하루를 마치면 이튿날 아침에 사진 한 장이 나온다.
// - 찾아오기: 밤마다 다음 날 몫을 한 번 굴린다. 낮에는 친숙부터(사건), 밤에는 연모부터 — [🌙 하루 마감]을 눌렀는데 누가 방문을 두드린다(끼어들기, actions[].detours). 다시 누르면 잔다.
//   상애인 사람이 찾아온 밤이면 이튿날 아침을 같이 맞는다. ⏩로 건너뛴 날에는 아무도 안 온다.
// - 사람마다의 글은 인물/<이름>.js의 out. 안 적은 사람은 아래 PLAIN을 쓴다.
// - 글은 무슨 일이 있었는지만. 대사와 매니저의 반응은 적지 않는다 — 그건 이야기의 몫이다.
const T = require('./numbers'), TOWN = require('./village'), D = T.date, V = T.visit;
const Q = JSON.stringify, EMPTY = '비움';
const batchim = (s) => (s.charCodeAt(s.length - 1) - 0xac00) % 28 > 0, wa = (s) => s + (batchim(s) ? '과' : '와'), iga = (s) => s + (batchim(s) ? '이' : '가');

// 그곳에서 있는 작은 일 셋 — 하나를 굴린다. 사진 밑에도 적힌다. 날씨 · 계절 · 시각과 어긋날 말은 적지 않는다
const TALES = {
  '언덕 전망대': ['난간에 기대 정제소 굴뚝을 찾아냈다. 여기서는 손톱만 하다.', '바람이 세서 둘 다 머리가 엉망이 됐다.', '누가 두고 간 망원경을 번갈아 들여다봤다.'],
  '마을 중심가': ['잡화점 진열장에서 서로에게 어울리는 것을 하나씩 골랐다.', '거리의 악사가 신청곡을 받아 줬다.', '꽃집 앞에서 꽃 한 송이를 덤으로 받았다.'],
  '호수 공원': ['데크 끝에 앉아 물에 비친 고리 행성을 봤다.', '오리 떼가 먹을 것을 달라고 끝까지 따라왔다.', '빌려 탄 조각배가 자꾸 제자리에서 돌았다.'],
  '숲속 산책로': ['갈림길마다 가위바위보로 길을 정했다.', '나뭇잎 사이로 든 빛이 서로의 얼굴에 무늬를 만들었다.', '오래된 나무에 누가 새긴 두 이름을 찾았다.'],
  강변: ['징검다리가 넓어 손을 잡아 줘야 건넜다.', '물수제비 다섯 번이면 소원 하나를 걸었다.', '갈대밭에서 길을 잃은 척 한참을 돌아갔다.'],
  꽃밭: ['꽃 한 다발을 고르는 데 오래 걸렸다.', '풍차 그늘에 자리를 펴고 앉았다.', '풍차 날개가 도는 횟수로 내기를 했다.'],
  해변: ['젖은 모래에 쓴 이름을 파도가 지웠다.', '조개껍데기를 하나씩 골라 서로 바꿨다.', '수평선에 걸린 행성을 말없이 오래 봤다.'],
  캠핑장: ['모닥불에 마시멜로를 굽다 하나를 새까맣게 태웠다.', '옆자리에서 고기 한 접시를 나눠 줬다.', '불가에 앉으니 할 말이 없어도 어색하지 않았다.'],
  온천: ['김이 자욱해 목소리로만 서로를 찾았다.', '삶은 계란을 까서 반쪽씩 먹었다.', '탕에서 나와 마신 찬 우유가 우리 정제소 것이었다.'],
  '천문 관측소': ['줄을 서서 기다리는 동안 별자리를 지어냈다.', '돔 안의 별 영사기가 둘만을 위해 한 번 더 돌았다.', '어두운 돔 안에서 어깨가 닿았다.'],
  놀이공원: ['관람차가 꼭대기에서 잠깐 멈췄다.', '인형 뽑기에 열두 번째에야 성공했다.', '귀신의 집 앞에서 서로 먼저 들어가라고 미뤘다.'],
  식당가: ['서로 다른 것을 시켜 나눠 먹었다.', '식당 주인이 정제소 식구를 알아보고 한 접시를 더 줬다.', '줄이 길어 간판을 하나씩 소리 내어 읽었다.'],
  광장: ['분수에 동전을 던지고 소원은 비밀로 했다.', '게시판에 붙은 정제소 이야기를 같이 읽었다.', '길거리 화가가 둘을 한 장에 그려 줬다.'],
  복합상가: ['같은 물건을 하나씩 사서 나눠 가졌다.', '유리 천장 아래에서 하늘을 구경했다.', '길을 잃어 같은 가게 앞을 세 번 지났다.'],
  '발전 시설': ['날개 도는 소리에 귀에 대고 말해야 들렸다.', '커다란 날개 그림자가 둘 위로 천천히 지나갔다.', '안내하던 기사가 꼭대기 문을 잠깐 열어 줬다.'],
};
const PLACES = TOWN.LIST.filter((p) => p.name in D.cost), OPEN_AIR = (p) => !p.in && !['온천', '천문 관측소', '식당가'].includes(p.name);   // 비를 맞는 곳
const PLAIN = {
  love: '호수 공원', date: '함께 걷는 것만으로 평소보다 말이 많아진다.',
  day: ['볼일이 있는 척 찾아왔지만 별일은 없다.', '지나가다 들렀다며 간식을 나눠 준다.'], night: ['잠이 안 온다며 방문 앞에 서 있다.', '할 말이 있다고 왔는데 좀처럼 꺼내지 못한다.'], morn: '먼저 깨어 곁에 있다.',
};

/** @param h { people, int, Q1, SUN, folk 식구 사이의 사건(folk.js) — 누구와 따로 만났는지를 거기서 읽는다, outside 정제소 밖의 장소 이름(밀브룩 · 다른 행성) } */
function buildDate({ people, int, Q1, SUN, folk, outside }) {
  const out = (p) => ({ ...PLAIN, ...(p.out || {}) }), text = (id, label) => ({ id, label, type: 'text', init: '', ...Q1 }), bool = (id, label) => ({ id, label, type: 'bool', init: false, ...Q1 });
  const by = (x, rows, other) => rows.reduceRight((rest, [name, e]) => `(${x} == ${Q(name)} ? ${e} : ${rest})`, String(other)), who = (x, f, other = '""') => by(x, people.map((p) => [p.name, f(p)]), other), at = (x, f, other = '""') => by(x, PLACES.map((p) => [p.name, f(p)]), other);
  const well = (p) => `${p.id}_in and ${p.id}_down == 0 and not ${p.id}_tank`, off = (p) => `(today_${p.id} == "휴식" or holiday or ${SUN})`, close = (p) => `${p.id}_in and ${p.id}_bond >= ${D.from}`;
  const free = (p) => `(${close(p)} and ${well(p)} and ${off(p)} and not ${p.id}_dated)`, isOut = outside.map((name) => `location == ${Q(name)}`).join(' or '), names = (f) => people.map((p, i) => `(${f(p)} ? ${i ? `(${people.slice(0, i).map(f).join(' or ')} ? " · " : "") + ` : ''}${Q(p.name)} : "")`).join(' + ');
  const each = (what, cond, n) => people.map((p) => ({ set: `${p.id}_${what}`, expr: `${cond(p)} ? min(100, ${p.id}_${what} + ${n(p)}) : ${p.id}_${what}` }));

  const vars = [
    { id: 'date_who', label: '데이트 — 누구와', type: 'enum', enum: [EMPTY, ...people.map((p) => p.name)], init: EMPTY, ...Q1 }, { id: 'date_at', label: '데이트 — 어디로', type: 'enum', enum: PLACES.map((p) => p.name), init: PLACES[0].name, ...Q1 },
    text('date_on', '데이트 중인 사람'), text('date_day', '오늘 데이트한 사람'), text('date_spot', '데이트한 곳'), int('date_no', '데이트의 작은 일', 1, 1, 3, Q1), bool('date_new', '데이트 첫 장면'), int('dates', '데이트한 날', 0, 0, 9999, Q1),
    int('visit_kind', '내일 찾아올 때', 0, 0, 2, Q1), text('visit_who', '내일 찾아올 사람'), int('visit_no', '찾아오는 까닭', 1, 1, 2, Q1), int('visit_roll', '찾아오기 굴림', 0, -99, 100, Q1),
    text('night_on', '밤에 찾아온 사람'), int('night_no', '밤에 찾아온 까닭', 1, 1, 2, Q1), bool('night_new', '밤 첫 장면'), text('morn_with', '같이 아침을 맞는 사람'), int('knocks', '밤에 찾아온 날', 0, 0, 9999, Q1),
  ];
  const personVars = (p) => [bool(`${p.id}_dated`, `${p.name} 이번 주 데이트`), text(`${p.id}_dt`, `${p.name} 지난 데이트`), int(`${p.id}_dates`, `${p.name}${batchim(p.name) ? '과' : '와'} 데이트한 날`, 0, 0, 9999, Q1)];
  const derived = [
    { id: 'away', label: '정제소 밖에 나와 있음', expr: isOut },   // 밀브룩과 다른 행성. 정제소에서 일어나는 일(사건 · 막 · 파티 · 찾아오기 · 같이 일하기)이 다 이것을 본다
    { id: 'date_free', label: '오늘 데이트할 수 있는 사람', expr: names(free) },
    { id: 'date_love', label: '가 보고 싶어 하는 곳', expr: who('date_who', (p) => Q(out(p).love)) },
    { id: 'date_cost', label: '데이트 비용', expr: at('date_at', (p) => D.cost[p.name], 0), format: '{v}cr' },
    { id: 'date_open', label: '그곳이 열림', expr: PLACES.filter((p) => p.lv).reduceRight((rest, p) => `(date_at == ${Q(p.name)} ? ${TOWN.openWhen(p)} : ${rest})`, 'true') },
    { id: 'date_up', label: '데이트로 오를 친밀도', expr: `${D.int} + (date_at == date_love ? ${D.love.int} : 0)` },
    // 그날 밤의 기분 — 다 같이 가는 나들이의 덤 대신이다(schema.js settle). 비 오는 날 야외면 준다
    { id: 'date_mood', label: '데이트 기분', expr: `(${D.mood} + ${who('date_day', (p) => `(date_spot == ${Q(out(p).love)} ? ${D.love.mood} : 0)`, 0)}) * (weather == "비" and (${PLACES.filter(OPEN_AIR).map((p) => `date_spot == ${Q(p.name)}`).join(' or ')}) ? ${D.rain} : 1)` },
    { id: 'date_tale', label: '데이트에서 있은 일', expr: at('date_spot', (p) => { const [a, b, c] = TALES[p.name].map(Q); return `(date_no == 1 ? ${a} : (date_no == 2 ? ${b} : ${c}))`; }) },
    // 못 떠나는 까닭 — 비어 있으면 떠날 수 있다
    { id: 'date_why', label: '데이트를 못 가는 까닭', expr: `date_who == ${Q(EMPTY)} ? "누구와 갈지 고른다" : (date_day != "" ? "오늘은 이미 다녀왔다" : (vy_day != "" ? "오늘은 " + vy_day + "에 간 날이다" : (fest ? "오늘은 다 같이 축제에 간다" : (snow_shut ? "눈에 길이 막혔다" : (cast_on ? "방송 중이다" : (bond_ask != "" and bond_ask != date_who ? "다음 입력은 " + bond_ask + "의 이야기다" : (hour >= ${D.until} or hour < 5 ? "너무 늦었다 — ${D.until}시 전에 나선다" : (${who('date_who', (p) => `(not (${close(p)}) ? "친애부터 갈 수 있다" : (not (${well(p)}) ? "쉬어야 한다" : (${p.id}_dated ? "이번 주에는 이미 다녀왔다" : (not ${off(p)} ? "오늘은 일하는 날이다" : ""))))`)} != "" ? ${who('date_who', (p) => `(not (${close(p)}) ? "친애부터 갈 수 있다" : (not (${well(p)}) ? "쉬어야 한다" : (${p.id}_dated ? "이번 주에는 이미 다녀왔다" : "오늘은 일하는 날이다")))`)} : (not date_open ? "아직 열리지 않은 곳이다" : (storm_on and (${PLACES.filter(OPEN_AIR).map((p) => `date_at == ${Q(p.name)}`).join(' or ')}) ? "폭우라 밖에는 못 간다 — 지붕이 있는 곳으로" : (credits < date_cost ? "돈이 모자란다" : "")))))))))))` },
  ];

  const go = {
    id: 'date_go', label: '💐 데이트 떠나기', mode: 'oneshot', when: 'date_why == ""', inject: '[데이트] 두 사람이 방금 정제소를 나섰다 — 누구와 어디에 왔는지는 [데이트 중]에 적힌 대로다. 도착하는 장면부터 쓴다.',
    effects: [
      ...each('int', (p) => `date_who == ${Q(p.name)}`, () => 'date_up'), ...folk.out('date_who', 'date_at'),
      { set: 'credits', expr: 'credits - date_cost' }, { set: 'wk_etc', expr: 'wk_etc - date_cost' },
      { set: 'date_on', expr: 'date_who' }, { set: 'date_day', expr: 'date_who' }, { set: 'date_spot', expr: 'date_at' }, { set: 'date_no', expr: 'rand(1, 3)' }, { set: 'date_new', expr: 'true' }, { set: 'dates', expr: 'dates + 1' },
      ...people.flatMap((p) => [{ set: `${p.id}_dated`, expr: `${p.id}_dated or date_who == ${Q(p.name)}` }, { set: `${p.id}_dates`, expr: `${p.id}_dates + (date_who == ${Q(p.name)} ? 1 : 0)` }]),
      { set: 'location', expr: 'date_at' }, { set: 'skip_min', expr: 'hour < 10 ? 600 - hour * 60 - minute : 30' },
    ],
  };

  // 하루 마감에 끼어든다 — 밤 열 시, 숙소. 데이트한 날이면 그 사람만 온다(다른 사람이 오면 이야기가 꼬인다)
  const comes = people.map((p) => `(visit_who == ${Q(p.name)} and ${well(p)} and ${p.id}_bond >= ${V.nightFrom})`).join(' or ');
  const detours = [{
    when: `visit_kind == 2 and (${comes}) and (date_day == "" or date_day == visit_who) and (bond_ask == "" or bond_ask == visit_who) and hour >= 5 and vy_on == ""`,   // 여행 중에는 방문이 없다. 둘만의 장면을 걸어 뒀으면 다른 사람은 안 온다
    effects: [
      ...each('int', (p) => `visit_who == ${Q(p.name)}`, () => V.int[1]), ...each('mood', (p) => `visit_who == ${Q(p.name)}`, () => V.mood[1]),
      { set: 'night_on', expr: 'visit_who' }, { set: 'night_no', expr: 'visit_no' }, { set: 'night_new', expr: 'true' }, { set: 'knocks', expr: 'knocks + 1' }, ...folk.onNight, { set: 'visit_kind', expr: '0' }, { set: 'visit_who', expr: '""' }, { set: 'date_on', expr: '""' }, { set: 'cast_on', expr: 'false' },
      { set: 'location', expr: '"숙소"' }, { set: 'skip_min', expr: `hour < ${V.hour} ? ${V.hour} * 60 - hour * 60 - minute : 0` },
    ],
    inject: '[아직 잠들지 않았다] 하루를 마치고 불을 끄려던 참에 누가 방문을 두드렸다. 오늘은 아직 안 끝났다 — 아침으로 넘기지 말고, 문을 두드리는 데서 시작해 그 밤의 장면을 쓴다.',
  }];

  // 낮에 찾아오기 — 매니저가 정제소에 있는 낮에 한 번. 명절과 데이트, 방송에는 안 온다
  const calm = `hour >= 9 and hour < 18 and not away and date_day == "" and pair_on == "" and not cast_on and day_id == "" and location != "진입로"`;   // 같이 일하는 중에도 안 온다(work.js)
  const events = [
    ...people.flatMap((p) => out(p).day.map((t, i) => ({
      id: `${p.id}_visit${i + 1}`, when: `visit_kind == 1 and visit_who == ${Q(p.name)} and visit_no == ${i + 1} and ${calm} and ${well(p)}`, notify: `${t} 매니저가 있는 곳으로 찾아온 것이다.`,
      effects: [{ set: 'visit_kind', expr: '0' }, { set: 'visit_who', expr: '""' }, { set: `${p.id}_int`, expr: `min(100, ${p.id}_int + ${V.int[0]})` }, { set: `${p.id}_mood`, expr: `min(100, ${p.id}_mood + ${V.mood[0]})` }],
    }))),
    // 첫 장면에서만 하는 말을 거둔다 · 정제소로 돌아왔으면 데이트가 끝난다
    { id: 'tie_seen', when: 'date_new or night_new or morn_with != ""', effects: [{ set: 'date_new', expr: 'false' }, { set: 'night_new', expr: 'false' }, { set: 'morn_with', expr: '""' }] },
    { id: 'date_end', when: 'date_on != "" and not away', effects: [{ set: 'date_on', expr: '""' }] },
  ];

  const directives = [
    { id: 'dating', when: 'date_on != "" and away', text: `[데이트 중] {${who('date_on', (p) => Q(wa(p.name)))}} 단둘이 {date_spot}에 와 있다. 다른 식구는 이 자리에 없다. {date_new ? "여기서 있는 일: " + date_tale + " " : ""}{${who('date_on', (p) => Q(out(p).date))}} 둘이 쓸 돈은 장부에서 이미 빠졌다. 언제 돌아갈지는 유저가 정한다.` },
    { id: 'night_visit', when: 'night_on != ""', text: `[한밤의 방문] {night_new ? ${who('night_on', (p) => { const [a, b] = out(p).night; return `(night_no == 1 ? ${Q(a)} : ${Q(b || a)})`; })} : ${who('night_on', (p) => Q(`${iga(p.name)} 매니저의 방에 와 있다.`))}} 지금 방에는 둘뿐이고 아직 그날 밤이다. 언제 잠들지는 유저가 정한다.` },
    { id: 'morn_with', when: 'morn_with != ""', text: `[같이 맞은 아침] 어젯밤 찾아온 사람이 아직 곁에 있다. {${who('morn_with', (p) => Q(out(p).morn))}} 아침 장면은 그 방에서 시작한다.` },
  ];

  // 하루 마감의 끝 — 기분까지 다 정해진 뒤에. 다음 날 찾아올 사람을 굴린다
  const can = (p) => `(${well(p)} and ${p.id}_bond >= (visit_kind == 2 ? ${V.nightFrom} : ${V.dayFrom}))`;
  const NIGHT = [
    ...people.flatMap((p) => [{ set: `${p.id}_dt`, expr: `date_day == ${Q(p.name)} ? date_spot : ""` }, { set: `${p.id}_dated`, expr: `${SUN} ? false : ${p.id}_dated` }]),
    { set: 'morn_with', expr: people.reduceRight((rest, p) => `(night_on == ${Q(p.name)} and ${p.id}_bond >= ${V.mornFrom} ? night_on : ${rest})`, '""') },
    ...['date_on', 'date_day', 'night_on', 'visit_who'].map((id) => ({ set: id, expr: '""' })), { set: 'date_new', expr: 'false' }, { set: 'night_new', expr: 'false' },
    { set: 'visit_roll', expr: 'rand(1, 100)' }, { set: 'visit_kind', expr: `visit_roll <= ${V.day} ? 1 : (visit_roll <= ${V.day + V.night} ? 2 : 0)` }, { set: 'visit_no', expr: 'rand(1, 2)' },
    { set: 'visit_roll', expr: `rand(1, max(1, ${people.map((p) => `(${can(p)} ? 1 : 0)`).join(' + ')}))` },
    ...people.flatMap((p) => [{ set: 'visit_roll', expr: `visit_roll - (${can(p)} ? 1 : 0)` }, { set: 'visit_who', expr: `visit_kind > 0 and visit_who == "" and visit_roll == 0 and ${can(p)} ? ${Q(p.name)} : visit_who` }]),
  ];

  const paper = {
    id: 'date_photo', look: 'photo', after: ['sleep'], when: 'was_date_day != ""', title: '{was_date_spot}', sub: `{was_month}월 {was_dom}일 · {${who('was_date_day', (p) => Q(wa(p.name)))}}`, note: '{was_date_tale}',
    photo: { bg: `{${by('was_date_spot', PLACES.map((p) => [p.name, Q(`bg.${p.w}.day.clear`)]), '""')}}`, people: people.filter((p) => p.eyes).map((p) => { const [no, [x, y]] = Object.entries(p.eyes).at(-1); return { img: `${p.key}.${p.outfit}.smile.${no}`, x, y, when: `was_date_day == ${Q(p.name)}` }; }) },
  };

  const lockOf = (p) => `{not ${p.id}_in ? "아직 없는 식구" : "친애부터 — 지금은 " + bond_${p.id}}`;
  const tab = {
    slots: [
      { var: 'date_who', label: '둘이서 갈 사람', say: '{date_who == "비움" ? "친애부터, 그 사람이 쉬는 날에" : "가고 싶은 곳 · " + date_love}', keep: true,
        choices: Object.fromEntries(people.map((p) => [p.name, { note: `{${p.id}_dated ? "이번 주에는 다녀왔다" : (${off(p)} ? "오늘 갈 수 있다" : "오늘은 일하는 날")} · 가고 싶은 곳 ${out(p).love}{${p.id}_dates > 0 ? " · 지금까지 " + ${p.id}_dates + "번" : ""}`, when: close(p), lock: lockOf(p) }])) },
      { var: 'date_at', label: '둘이서 갈 곳', say: '{date_cost > 0 ? "둘이 " + date_cost + "cr" : "돈이 안 든다"} · 친밀도 +{date_up}', keep: true,
        choices: Object.fromEntries(PLACES.map((p) => [p.name, { note: `${D.cost[p.name] ? `둘이 ${D.cost[p.name]}cr` : '돈이 안 든다'}${OPEN_AIR(p) ? '' : ' · 비가 와도 그대로'}{date_love == ${Q(p.name)} ? " · 💗 가고 싶어 하던 곳" : ""}`, ...(p.lv ? { when: TOWN.openWhen(p), lock: `${TOWN.ZONES[p.zone].label} Lv${p.lv}부터` } : {}) }])) },
    ],
    actions: ['date_go'],
    actionInfo: { date_go: { title: `💐 {date_who == ${Q(EMPTY)} ? "둘이서 나들이" : date_who + " · " + date_at}`, note: `{date_why != "" ? date_why : "다음 입력에 떠난다 — 친밀도 +" + date_up + ", 오늘 밤 기분도 오른다" + (date_cost > 0 ? ". 둘이 " + date_cost + "cr" : "")}`, button: '떠나기' } },
    note: `둘이서 가는 데이트는 친애부터다. 그 사람이 쉬는 날 · 휴일 · 일요일에, ${D.until}시 전에 나선다. 한 사람이 한 주에 한 번.`,
  };
  const todo = [{ when: `date_free != "" and date_day == "" and vy_day == "" and hour < ${D.until} and hour >= 5 and not fest and not snow_shut`, text: '💐 {date_free} — 오늘 둘이서 나들이를 갈 수 있다', tab: 'trip', tone: 'ok' }];

  return {
    vars, personVars, derived, actions: [go], detours, events, directives, NIGHT, paper, tab, todo,
    /** 그날 밤 기분에 더할 것 — 쉬는 날이면 다 같이 간 나들이의 덤과 견줘 큰 쪽만 */
    heart: (p, tripped) => `(date_day == ${Q(p.name)} ? max(0, date_mood - (${tripped} ? trip_mood : 0)) : 0)`,
    /** 오늘 일 · 지난 하루의 글 — 데이트가 나들이를 이긴다 */
    now: (p, rest) => `(date_day == ${Q(p.name)} ? "데이트 — " + date_spot : ${rest})`,
    said: (p, rest) => `(${p.id}_dt != "" ? " · 매니저와 " + ${p.id}_dt + " 데이트" : ${rest})`,
  };
}

module.exports = { buildDate, TALES, PLACES, PLAIN, OPEN_AIR };
