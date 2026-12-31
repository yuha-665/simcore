'use strict';
// 🌧️ 날씨 — 한 주 예보와 철 넷(장마 · 가뭄 · 폭우 · 폭설). schema.js가 부른다. 설계: docs/design-바이오로이드-날씨와-마을.md, 숫자는 numbers.js의 sky · wx
//
// - 예보는 늘 맞는다. 토요일 밤에 다음 월~일을 한꺼번에 굴린다. 장마와 가뭄은 그 한 주 전 일요일부터 안다(wx_soon), 폭우와 폭설은 그 주 예보에서 안다.
// - **일요일 장터는 날씨로 안 막힌다.** 폭우는 화~금, 폭설은 월~목에만 온다. 토요일의 축제와도 안 겹친다.
// - 철은 날수(elapsed)로 적어 둔다 — wx_from ~ wx_to. 폭설은 그 주의 월요일(snow_mon)과 모양(snow_kind). 뽑는 때는 한 해에 넷(wx_step이 그해 어디까지 뽑았나)이라, 하던 판에 들어오면 다음 때부터 온다.
// - 준비하면 거의 본전, 손 놓으면 조금 손해. 난이도 칸 wx가 손해의 배수다(평화 0 · 보통 1 · 지옥 2). 나쁜 일만 있는 날씨는 없다 — 장마는 시원하고 물값이 안 들고, 가뭄에는 식수가, 폭설에는 연료가 비싸게 팔린다.
// - 사람마다의 반응은 인물/<이름>.js의 wx. 안 적은 사람은 아래 PLAIN.
// - 모의실험(balance-sim.js의 seasons · skyWeek)이 같은 규칙을 따로 옮겨 적었다. 굴림을 고치면 거기도 고친다 — tycoon-vars.js가 한 해 횟수를 견준다.
const T = require('./numbers'), W = T.wx, K = T.sky, { byHard, sayHard, onlyIf } = require('./level');
const Q = JSON.stringify, WEEK = ['월', '화', '수', '목', '금', '토', '일'], DAY7 = [1, 2, 3, 4, 5, 6, 7], RAIN = '장마', DRY = '가뭄';
const batchim = (s) => (s.charCodeAt(s.length - 1) - 0xac00) % 28 > 0, eun = (s) => s + (batchim(s) ? '은' : '는');
const PLAIN = (p) => ({ rain: `${eun(p.name)} 창밖의 비를 한참 내다본다.`, dry: `${eun(p.name)} 마른 밭을 보며 그늘을 찾는다.`, snow: `${eun(p.name)} 난로 곁에 자리를 잡는다.`, ...(p.wx || {}) });

/** @param h { people, int, Q1, SUN, crops(작물 변수들) } */
function buildWeather({ people, int, Q1, SUN, crops }) {
  const SAT = 'weekday == "토"', bool = (id, label) => ({ id, label, type: 'bool', init: false, ...Q1 });
  const dayName = (x) => WEEK.slice(0, -1).reduceRight((rest, d, i) => `(${x} == ${i + 1} ? ${Q(d)} : ${rest})`, Q('일'));
  const add = (v, n, hi) => `clamp(${v} + ${n}, 0, ${hi})`, all = (what, n) => people.map((p) => ({ set: `${p.id}_${what}`, expr: `${p.id}_in ? ${add(`${p.id}_${what}`, n, 100)} : ${p.id}_${what}` }));
  const cash = (cost) => [{ set: 'wk_etc', expr: `wk_etc - ${cost}` }, { set: 'credits', expr: `credits - ${cost}` }];   // 정산서의 '마을 · 그 밖'
  const hurts = `not (${onlyIf((h) => h.wx === 0)})`;   // 손해가 있는 난이도인가 — 평화에는 채비할 것이 없다
  const dryGrow = byHard((h) => `max(1, floor(plot_grow * ${Math.max(0, 1 - (1 - W.dry.keep) * h.wx)}))`);   // 가뭄이어도 구획마다 하나는 난다

  const vars = [
    { id: 'wx_kind', label: '철', type: 'text', init: '', ...Q1 }, int('wx_from', '철이 시작하는 날', 0, 0, 999999, Q1), int('wx_to', '철이 끝나는 날', 0, 0, 999999, Q1), int('wx_told', '철을 알림', 0, 0, 2, Q1),
    int('wx_step', '올해 뽑은 철', 0, 0, 999999, Q1), int('wx_dry', '지난 가뭄의 해', 0, 0, 999999, Q1), int('wx_pick', '뽑은 철', 0, 0, 3, Q1), int('wx_wk', '예보 주의 철', 0, 0, 2, Q1),
    bool('wx_ready', '장마 채비'), bool('wx_wet', '이번 주 밭에 물을 댐'),
    int('wx_storm', '폭우 오는 요일', 0, 0, 7, Q1), bool('storm_on', '오늘 폭우'), bool('storm_ready', '폭우 채비'), int('storm_told', '폭우를 알린 날', 0, 0, 999999, Q1),
    int('snow_w1', '첫 폭설 주', 0, 0, 999999, Q1), int('snow_w2', '둘째 폭설 주', 0, 0, 999999, Q1), int('snow_mon', '폭설 주의 월요일', 0, 0, 999999, Q1), int('snow_kind', '폭설 모양', 1, 1, 3, Q1),
    int('snow_open', '길을 낸 날', 0, 0, 999999, Q1), int('snow_told', '폭설을 알린 주', 0, 0, 999999, Q1),
  ];

  const inSeason = (day) => `wx_kind != "" and ${day} >= wx_from and ${day} <= wx_to`, on = (kind) => `wx_on == ${Q(kind)}`, snowDay = (k) => `(snow_a > 0 and ${k} >= snow_a and ${k} <= snow_z)`;
  const ICON = { 맑음: '☀️', 흐림: '☁️', 비: '🌧️' }, iconOf = (x) => Object.entries(ICON).reduceRight((rest, [w, i]) => `(${x} == ${Q(w)} ? ${Q(i)} : ${rest})`, Q('❄️'));
  const WHEN = '(wx_in == 1 ? "내일" : wx_in + "일 뒤")', nth = 'floor((elapsed - wx_from) / 7) + 1', rainHurt = sayHard((h) => (h.wx ? `낮은 1~${T.field.low}구획은 토요일에 ${W.rain.soak * h.wx}개씩 덜 거두고, ` : '')), damp = (h) => W.rain.damp * h.wx;
  const derived = [
    { id: 'wx_on', label: '지금 철', expr: `${inSeason('elapsed')} ? wx_kind : ""` },
    { id: 'wx_in', label: '철까지 남은 날', expr: 'wx_from - elapsed' },
    { id: 'wx_soon', label: '다가오는 철', expr: 'wx_kind != "" and wx_in > 0 and wx_in <= 8 ? wx_kind : ""' },   // 한 주 전 일요일부터
    { id: 'wx_sat', label: '오는 토요일의 철', expr: `${inSeason('elapsed + 6 - dow')} ? wx_kind : ""` },
    { id: 'plot_got', label: '구획마다 거둘 것(장마에는 낮은 구획만)', expr: `wx_sat == ${Q(RAIN)} ? ${byHard((h) => `max(1, plot_grow - ${W.rain.soak * h.wx})`)} : (wx_sat == ${Q(DRY)} and not wx_wet ? ${dryGrow} : plot_grow)`, format: '{v}개' },
    { id: 'pour_need', label: '밭에 댈 물', expr: `(plot_grow - ${dryGrow}) * (${crops.map((c) => `${c}_plots`).join(' + ')}) * ${W.dry.pour}`, format: '{v}병' },
    { id: 'pour_cost', label: '급수차 값', expr: `(plot_grow - ${dryGrow}) * (${crops.map((c) => `${c}_plots`).join(' + ')}) * ${W.dry.truck}`, format: '{v}cr' },
    { id: 'wx_prep_cost', label: '장마 채비 값', expr: `${W.rain.prep.base} + ${W.rain.prep.each} * joined`, format: '{v}cr' },
    // 폭우 — 이번 예보 주의 요일(wx_storm)
    { id: 'storm_in', label: '폭우까지', expr: 'wx_storm > dow ? wx_storm - dow : 0', format: '{v}일' },
    { id: 'storm_day', label: '폭우 요일', expr: dayName('wx_storm') },
    // 폭설 — 지금 예보 주에 있으면 그 요일들. 일요일에는 다음 한 주를 본다
    { id: 'snow_a', label: '폭설 첫 요일', expr: 'snow_mon > 0 and snow_mon == elapsed - dow + 1 ? (snow_kind == 3 ? 2 : 1) : 0' }, { id: 'snow_z', label: '폭설 끝 요일', expr: 'snow_kind == 1 ? 3 : 4' },
    { id: 'snow_on', label: '오늘 폭설', expr: snowDay('dow') },
    { id: 'snow_shut', label: '길이 막힘', expr: 'snow_on and (snow_open == 0 or elapsed <= snow_open)' },
    { id: 'snow_late', label: '내일 아침 택배가 못 온다', expr: 'snow_a > 0 and dow + 1 > snow_a and dow + 1 <= snow_z and snow_open == 0' },   // 첫날 아침 것까지는 온다
    { id: 'snow_wait', label: '길이 열리기까지', expr: 'snow_z + 1 - dow', format: '{v}일' },
    { id: 'snow_week', label: '폭설이 든 주', expr: 'snow_mon > 0 and elapsed >= snow_mon and elapsed <= snow_mon + 6' },
    { id: 'wx_big', label: '날씨 사건이 있는 날', expr: `storm_on or (snow_on and dow == snow_a) or (wx_to > 0 and (elapsed == wx_from or elapsed == wx_to + 1))` },   // 그날은 랜덤 사건을 안 겹친다
    // 나들이 — 길이 막혔거나, 폭우에 야외면 못 간다. 온천은 폭우에도 간다
    { id: 'trip_off', label: '나들이를 못 감', expr: `snow_shut or (storm_on and not (${K.trip.warmAt.map((n) => `trip == ${Q(n)}`).join(' or ')}))` },
    { id: 'wx_mood', label: '날씨와 기분', expr: `(${on(RAIN)} and weather == "비" and not wx_ready ? ${byHard((h) => -damp(h))} : 0) + (snow_shut ? ${W.snow.cozy} : 0)` },
    { id: 'wx_water', label: '가뭄의 물값', expr: `${on(DRY)} ? ${byHard((h) => 1 + W.dry.water * h.wx)} : 1`, format: '{v}배' },
    { id: 'wx_heat', label: '폭설의 연료비', expr: `snow_on ? ${byHard((h) => W.snow.heat * h.wx)} : 0` },
    // 글
    { id: 'sky_name', label: '날씨', expr: 'storm_on ? "폭우" : (snow_on ? "폭설" : weather)' }, { id: 'sky_icon', label: '날씨 그림', expr: `storm_on ? "⛈️" : (snow_on ? "🌨️" : ${iconOf('weather')})` },
    ...DAY7.map((k) => ({ id: `sky_i${k}`, label: `${WEEK[k - 1]}요일 그림`, expr: `wx_storm == ${k} ? "⛈️" : (${snowDay(k)} ? "🌨️" : ${iconOf(`fw_${k}`)})` })),
    { id: 'wx_head', label: '예보의 큰일', expr: `(storm_in > 0 ? storm_day + "요일 폭우 · " : "") + (snow_a > dow ? ${dayName('snow_a')} + "요일부터 폭설 · " : "")` },
    { id: 'wx_price', label: '날씨와 시세', expr: `(${on(DRY)} ? " · 가뭄이라 식수 +${W.dry.price}" : "") + (snow_week ? " · 폭설이라 연료 +${W.snow.price}" : "")` },
    { id: 'wx_title', label: '철 — 띠', expr: `wx_on != "" ? (${on(RAIN)} ? "🌧️ " : "☀️ ") + wx_on + " " + (${nth}) + "주째 — " + (wx_to - elapsed > 0 ? wx_to - elapsed + "일 더" : "오늘까지") : (wx_soon != "" ? (wx_soon == ${Q(RAIN)} ? "🌧️ " : "☀️ ") + (wx_in == 1 ? "내일" : wx_in + "일 뒤 월요일") + "부터 " + wx_soon + " — " + ((wx_to - wx_from + 1) / 7) + "주쯤" : "")` },
    { id: 'wx_day_title', label: '큰 날씨 — 띠', expr: `storm_on ? "⛈️ 오늘은 폭우" : (storm_in > 0 ? "⛈️ " + (storm_in == 1 ? "내일" : storm_day + "요일") + " 폭우" : (snow_on ? "🌨️ 폭설 — " + (snow_shut ? snow_wait + "일 뒤에 길이 열린다" : "길은 내 뒀다") : (snow_a > dow ? "🌨️ " + ${dayName('snow_a')} + "요일부터 " + ${dayName('snow_z')} + "요일까지 폭설" : "")))` },
    // 모델에게 가는 한 줄 — 숫자 없이, 어떤 때인지만
    { id: 'wx_say', label: '철 — 현황', expr: `(${on(RAIN)} ? "장마 " + (${nth}) + "주째. 비가 잦고 서늘하며, 빨래가 안 마르고 벽에 습기가 찬다" + (wx_ready ? ". 채비를 해 둬 지낼 만하다" : ". 다들 조금 눅눅하게 처져 있다") : "") + (${on(DRY)} ? "가뭄 " + (${nth}) + "주째. 비가 안 온 지 오래라 밭이 갈라지고 물을 아껴 쓴다" + (wx_wet ? ". 이번 주 밭에는 물을 대 뒀다" : "") : "") + (wx_on != "" and (storm_on or snow_on) ? " / " : "")`
      + ` + (storm_on ? "오늘은 폭우 — 야외로는 못 나간다" : "") + (snow_on ? (snow_shut ? "폭설 — 길이 눈에 막혀 정제소 밖으로 못 나가고 택배도 안 온다. 정제소 안과 마당까지만 다닌다" : "폭설이지만 다 같이 길을 내 둬 밀브룩까지 다닐 수 있다") : "") + (wx_on == "" and wx_soon != "" ? ${WHEN} + "부터 " + wx_soon + " 예보" : "")` },
  ];

  const season = `wx_on == ${Q(DRY)} and not (${SUN}) and not wx_wet and pour_need > 0 and ${hurts}`;
  const actions = [
    { id: 'wx_prep', label: '🧰 장마 채비', mode: 'oneshot', instant: true, when: `(${on(RAIN)} or wx_soon == ${Q(RAIN)}) and not wx_ready and credits >= wx_prep_cost and ${hurts}`,
      inject: '[장마 채비] 정제소 식구가 다 같이 장마 채비를 했다 — 창틈을 막고, 이불과 빨래를 난로 곁에 널 줄을 매고, 방마다 숯과 마른 수건을 들였다.', effects: [...cash('wx_prep_cost'), { set: 'wx_ready', expr: 'true' }] },
    { id: 'wx_pour', label: '💧 밭에 물 대기', mode: 'oneshot', instant: true, when: `${season} and water >= pour_need`,
      inject: '[가뭄] 창고의 식수를 길어다 갈라진 밭에 물을 댔다 — 이번 주 거둘 것은 지켰다.', effects: [{ set: 'water_val', expr: 'max(0, water_val - round(water_val * pour_need / max(water, 1)))' }, { set: 'water', expr: 'water - pour_need' }, { set: 'wx_wet', expr: 'true' }] },
    { id: 'wx_truck', label: '🚛 급수차 부르기', mode: 'oneshot', instant: true, when: `${season} and credits >= pour_cost`,
      inject: '[가뭄] 읍내 급수차를 불러 갈라진 밭에 물을 댔다 — 이번 주 거둘 것은 지켰다.', effects: [...cash('pour_cost'), { set: 'wx_wet', expr: 'true' }] },
    { id: 'storm_prep', label: '🧰 단단히 해 두기', mode: 'oneshot', instant: true, when: `storm_in > 0 and not storm_ready and credits >= ${W.storm.prep} and ${hurts}`,
      inject: '[폭우 채비] 창고 지붕에 방수포를 묶고 사료 포대를 안쪽으로 옮기고 배전반에 덮개를 씌웠다.', effects: [...cash(W.storm.prep), { set: 'storm_ready', expr: 'true' }] },
  ];

  const flooded = sayHard((h) => (h.wx ? '밤새 폭우가 쏟아져 창고 지붕이 샜다 — 사료 포대가 젖어 못 쓰게 됐고, 배전반에 물이 튀어 전기가 한동안 나갔다. 오늘 바깥일은 다 접는다.' : '창문이 떨릴 만큼 폭우가 쏟아진다 — 정제소는 끄떡없지만 오늘 바깥일은 다 접는다. 바로 옆에서도 목소리를 높여야 들린다.')).replace(/^\{|\}$/g, '');
  const events = [
    { id: 'wx_rain_in', when: `${on(RAIN)} and wx_told < 1`, effects: [{ set: 'wx_told', expr: '1' }], notify: '장마가 시작됐다 — 이제 몇 주는 비가 잦다. 서늘하고 물은 넉넉하지만, 빨래가 안 마르고 정제소 구석구석이 눅눅해진다.' },
    { id: 'wx_rain_out', when: `wx_kind == ${Q(RAIN)} and elapsed > wx_to`, effects: [{ set: 'wx_kind', expr: '""' }, { set: 'wx_told', expr: '2' }, ...all('mood', W.rain.over)], notify: '장마가 걷혔다 — 오랜만에 해가 났다. 창문을 다 열고, 밀린 이불과 빨래를 마당 가득 널었다.' },
    { id: 'wx_dry_in', when: `${on(DRY)} and wx_told < 1`, effects: [{ set: 'wx_told', expr: '1' }], notify: '가뭄이 들었다 — 하늘에 구름 한 점 없고 밭이 갈라지기 시작했다. 읍내에서도 물을 아껴 쓰라는 방송이 나온다. 마실 물은 어디서나 비싸게 팔린다.' },
    { id: 'wx_dry_out', when: `wx_kind == ${Q(DRY)} and elapsed > wx_to`, effects: [{ set: 'wx_kind', expr: '""' }, { set: 'wx_told', expr: '2' }, ...all('mood', W.dry.over)], notify: '드디어 비가 온다 — 가뭄 끝의 단비다. 마른 흙냄새가 올라오고, 다들 일손을 놓고 처마 밑으로 나와 비를 본다.' },
    { id: 'wx_storm_day', when: 'storm_on and storm_told != elapsed', effects: [{ set: 'storm_told', expr: 'elapsed' }, { set: 'feed', expr: `storm_ready ? feed : max(feed - ${byHard((h) => W.storm.feed * h.wx)}, 0)` }, { set: 'power', expr: `storm_ready ? power : max(power - ${byHard((h) => W.storm.power * h.wx)}, 0)` }],
      notify: `{storm_ready ? "폭우가 쏟아진다 — 미리 단단히 해 둔 덕에 창고도 배전반도 멀쩡하다. 오늘 바깥일은 다 접는다. 바로 옆에서도 목소리를 높여야 들린다." : ${flooded}}` },
    { id: 'wx_snow_day', when: 'snow_on and snow_told != snow_mon', effects: [{ set: 'snow_told', expr: 'snow_mon' }], timeout: 3,
      notify: '밤새 폭설이 내려 진입로가 통째로 사라졌다 — 트럭도 사람도 못 다닌다. 난로 곁에서 녹기를 기다릴지, 다 같이 삽을 들지 정해야 한다.',
      choices: [
        { label: `⛏️ 다 같이 길을 낸다 (모두 컨디션 −${W.snow.dig} · 내일부터 다닐 수 있다)`, when: 'snow_shut', effects: [{ set: 'snow_open', expr: 'elapsed' }, ...all('cond', -W.snow.dig)], inject: '[폭설] 다 같이 삽을 들고 진입로를 냈다 — 이웃 농가가 트랙터를 몰고 와 거들었다. 내일이면 길이 열린다.' },
        { label: `🔥 녹을 때까지 들어앉는다 (그동안 밤마다 모두 기분 +${W.snow.cozy})`, effects: [], inject: '[폭설] 길이 녹을 때까지 정제소에 들어앉기로 했다 — 난로 곁에 다 같이 모여 지낸다.' },
      ] },
  ];

  // 밤 — 오늘 밤이 지나면 예보의 다음 칸이 오늘이 된다. 토요일 밤에는 그다음에 새 한 주를 굴린다
  const nextOf = (p) => DAY7.slice(0, -1).reduceRight((rest, k) => `(dow == ${k - 1} ? ${p}_${k} : ${rest})`, `${p}_7`), meanTemp = K.mean.slice(0, -1).reduceRight((rest, t, i) => `(month == ${i + 1} ? ${t} : ${rest})`, String(K.mean[11]));
  const MON = 'elapsed + 2', free = '(wx_kind == "" or wx_to <= elapsed)', due = (x, phase) => `(month == ${x.month} and dom >= ${x.dom} and wx_step < year * 4 + ${phase})`, sp = W.dry.spring, fa = W.dry.fall;
  const wet = `(wx_wk == 1 ? ${W.rain.sky.wet} : (wx_wk == 2 ? ${W.dry.sky.wet} : ${K.wet}))`, dim = `(wx_wk == 1 ? ${W.rain.sky.wet + W.rain.sky.cloudy} : (wx_wk == 2 ? ${W.dry.sky.wet + W.dry.sky.cloudy} : ${K.wet + K.cloudy}))`, after = (kind) => `(wx_kind == ${Q(kind)} and wx_to == elapsed + 1)`;
  const blizzard = (k) => `(${SAT} and snow_mon == ${MON}${k === 1 ? ' and snow_kind != 3' : k === 4 ? ' and snow_kind != 1' : ''})`;
  const NIGHT = [
    { set: 'wx_wet', expr: `${SAT} ? false : wx_wet` }, { set: 'storm_ready', expr: 'storm_on ? false : storm_ready' },
    { set: 'weather', expr: nextOf('fw') }, { set: 'temp', expr: nextOf('ft') }, { set: 'storm_on', expr: 'wx_storm > 0 and wx_storm == dow + 1' },
    // 철 뽑기 — 봄 가뭄(4월) · 장마(6월) · 늦여름 가뭄(8월) · 폭설(12월). 첫해 봄에는 가뭄이 없다(막 시작한 판)
    { set: 'wx_roll', expr: 'rand(1, 100)' },
    { set: 'wx_pick', expr: `not (${SAT}) or not ${free} ? 0 : (${due(sp, 1)} ? (elapsed >= 60 and wx_roll <= ${sp.p} ? 1 : 3) : (${due(W.rain, 2)} ? 2 : (${due(fa, 3)} ? (wx_dry != year and wx_roll <= (elapsed < 200 ? ${fa.first} : ${fa.p}) ? 1 : 3) : 0)))` },
    { set: 'wx_step', expr: `wx_pick > 0 ? year * 4 + (month == ${sp.month} ? 1 : (month == ${W.rain.month} ? 2 : 3)) : wx_step` }, { set: 'wx_dry', expr: 'wx_pick == 1 ? year : wx_dry' },
    { set: 'wx_from', expr: `wx_pick == 1 or wx_pick == 2 ? elapsed + 9 + 7 * rand(0, wx_pick == 2 ? ${W.rain.late} : ${W.dry.late}) : wx_from` },
    { set: 'wx_to', expr: `wx_pick == 1 or wx_pick == 2 ? wx_from + 7 * rand(${W.rain.weeks[0]}, ${W.rain.weeks[1]}) - 1 : wx_to` },
    { set: 'wx_kind', expr: `wx_pick == 1 ? ${Q(DRY)} : (wx_pick == 2 ? ${Q(RAIN)} : wx_kind)` }, { set: 'wx_told', expr: 'wx_pick == 1 or wx_pick == 2 ? 0 : wx_told' }, { set: 'wx_ready', expr: 'wx_pick == 1 or wx_pick == 2 ? false : wx_ready' },
    { set: 'wx_pick', expr: `${SAT} and month == ${W.snow.month} and wx_step < year * 4 + 4 ? 1 : 0` }, { set: 'wx_step', expr: 'wx_pick == 1 ? year * 4 + 4 : wx_step' },
    { set: 'snow_w1', expr: `wx_pick == 1 ? ${MON} + 7 * rand(0, ${W.snow.late}) : snow_w1` }, { set: 'snow_w2', expr: `wx_pick == 1 ? (rand(1, 100) <= ${W.snow.again} ? snow_w1 + 7 * rand(${W.snow.gap[0]}, ${W.snow.gap[1]}) : 0) : snow_w2` },
    { set: 'wx_pick', expr: `${SAT} and (snow_w1 == ${MON} or snow_w2 == ${MON}) ? 1 : 0` }, { set: 'snow_mon', expr: `wx_pick == 1 ? ${MON} : snow_mon` }, { set: 'snow_kind', expr: 'wx_pick == 1 ? rand(1, 3) : snow_kind' }, { set: 'snow_open', expr: 'wx_pick == 1 ? 0 : snow_open' },
    // 한 주 — 철이 든 주는 비 · 맑음의 몫과 기온이 다르다. 철이 드는 월요일(장마는 비 · 가뭄은 맑음)과 끝난 월요일(장마 뒤 맑음 · 가뭄 뒤 비)은 정해 둔다 — 그날의 글과 어긋나지 않게
    { set: 'wx_wk', expr: `${SAT} ? (wx_kind != "" and wx_from <= ${MON} and wx_to >= ${MON} ? (wx_kind == ${Q(RAIN)} ? 1 : 2) : 0) : wx_wk` }, { set: 'wx_storm', expr: `${SAT} ? 0 : wx_storm` },
    { set: 'wx_week', expr: `rand(-${K.week}, ${K.week})` },
    ...DAY7.flatMap((k) => [
      { set: 'wx_roll', expr: `rand(-${K.day}, ${K.day})` }, { set: `ft_${k}`, expr: `${SAT} ? ${meanTemp} + wx_week + wx_roll + (wx_wk == 1 ? ${W.rain.temp} : (wx_wk == 2 ? ${W.dry.temp} : 0)) : ft_${k}` },
      { set: 'wx_roll', expr: 'rand(1, 100)' },
      { set: `fw_${k}`, expr: `${SAT} ? ${k === 1 ? `(${after(RAIN)} or (wx_wk == 2 and wx_from == ${MON}) ? "맑음" : (${after(DRY)} or (wx_wk == 1 and wx_from == ${MON}) ? "비" : ` : '('}wx_roll <= ${wet} ? (ft_${k} <= ${K.snowAt} ? "눈" : "비") : (wx_roll <= ${dim} ? "흐림" : "맑음")${k === 1 ? '))' : ')'} : fw_${k}` },
      { set: `ft_${k}`, expr: `${SAT} and fw_${k} == "비" ? ft_${k} + ${K.rainCool} : ft_${k}` },
      ...(k <= 4 ? [{ set: `fw_${k}`, expr: `${blizzard(k)} ? "눈" : fw_${k}` }, { set: `ft_${k}`, expr: `${blizzard(k)} ? min(ft_${k}, ${W.snow.temp}) : ft_${k}` }] : []),
      ...(k >= 2 && k <= 5 ? [{ set: 'wx_roll', expr: 'rand(1, 100)' }, { set: 'wx_storm', expr: `${SAT} and wx_storm == 0 and fw_${k} == "비" and month >= 4 and month <= 10 and wx_roll <= (wx_wk == 1 ? ${W.storm.p[1]} : ${W.storm.p[0]}) ? ${k} : wx_storm` }] : []),
    ]),
  ];

  const mood = (k) => people.map((p) => `{${p.id}_in ? ${Q(`${PLAIN(p)[k]} `)} : ""}`).join('');
  const directives = [['rain', '장마 첫날', `${on(RAIN)} and elapsed == wx_from`], ['dry', '가뭄 첫날', `${on(DRY)} and elapsed == wx_from`], ['snow', '폭설 첫날', 'snow_on and dow == snow_a']]
    .map(([k, title, when]) => ({ id: `wx_${k}_day`, when, text: `[${title}] 식구들의 모습 — 자리에 있는 사람만, 한 번씩 가볍게: ${mood(k)}` }));

  const info = (title, note, button, showWhen) => ({ title, note, button, showWhen });
  const tab = {
    actions: actions.map((a) => a.id),
    actionInfo: {
      wx_prep: info('🧰 장마 채비', `이번 장마 동안 비 오는 밤에 기분이 안 깎인다(그냥 두면 밤마다 모두 −${sayHard((h) => damp(h))}). 한 번만 하면 된다`, '{wx_prep_cost}cr 들이기', `(${on(RAIN)} or wx_soon == ${Q(RAIN)}) and not wx_ready and ${hurts}`),
      wx_pour: info('💧 우리 식수로 밭에 물 대기', '이번 토요일에 구획마다 {plot_got} → {plot_grow}개. 창고에 식수 {water}병', '{water < pour_need ? "식수 모자람 · " + pour_need + "병" : pour_need + "병 붓기"}', `${season}`),
      wx_truck: info('🚛 급수차 부르기', '식수가 없거나 팔 것을 남기고 싶을 때. 이번 토요일에 구획마다 {plot_got} → {plot_grow}개', '{pour_cost}cr에 부르기', `${season}`),
      storm_prep: info('🧰 폭우 채비', `{storm_day}요일 폭우 전날까지. 그냥 두면 사료 ${sayHard((h) => W.storm.feed * h.wx)}포대가 젖고 전력이 ${sayHard((h) => W.storm.power * h.wx)} 떨어진다`, `${W.storm.prep}cr 들이기`, `storm_in > 0 and not storm_ready and ${hurts}`),
    },
    // 예보 화면 맨 위의 띠 둘 — 철, 큰 날씨
    bands: [
      `<div class="wx-band {wx_title == "" ? "wx-none" : (wx_on == "" ? "wx-soon" : "")}"><b class="sct-led">{wx_title}</b><p>{(wx_on != "" ? wx_on : wx_soon) == ${Q(RAIN)} ? ${Q('비가 잦고 서늘하다. ')} + ${asText(rainHurt)} + (wx_ready ? "채비를 해 둬 비 오는 밤에도 기분은 안 깎인다. " : ${byHard((h) => Q(h.wx ? `비 오는 밤마다 모두 기분 −${damp(h)}. ` : ''))}) + "비 오는 날은 수도비가 안 든다" : ${byHard((h) => Q(h.wx ? `수도비 ${1 + W.dry.water * h.wx}배, 토요일 수확이 ${h.wx > 1 ? '거의 없다' : '절반쯤'}. ` : '비가 거의 안 온다. '))} + (wx_wet ? "이번 주는 물을 대 뒀다. " : "") + "식수가 하나에 ${W.dry.price}cr 비싸게 팔린다"}</p></div>`,
      `<div class="wx-band {wx_day_title == "" ? "wx-none" : (storm_on or snow_on ? "" : "wx-soon")}"><b class="sct-led">{wx_day_title}</b><p>{storm_on or storm_in > 0 ? "야외 나들이와 데이트를 못 간다. " + (${hurts} ? (storm_ready ? "단단히 해 뒀다" : (storm_on ? "" : "전날까지 단단히 해 두면 피해가 없다")) : "") : "길이 막혀 나들이를 못 가고 택배가 쉰다. " + (snow_on ? "" : ${dayName('snow_a')} + "요일 아침 것까지는 온다 — 사료를 넉넉히. ") + "연료가 이번 주 하나에 ${W.snow.price}cr 비싸게 팔린다"}</p></div>`,
    ].join(''),
    note: '<p>철 — 해마다 6월 말쯤 장마, 두 해에 한 번쯤 가뭄. 한 주 전에 알려 준다. 겨울에는 며칠씩 폭설이 온다</p>',
  };
  const todo = [
    { when: `wx_soon == ${Q(RAIN)} and not wx_ready and ${hurts}`, text: `🌧️ {${WHEN}}부터 장마 — 채비하기 {wx_prep_cost}cr`, tab: 'sky', tone: 'warn' },
    { when: `${on(RAIN)} and not wx_ready and ${hurts} and wx_to - elapsed >= 3`, text: '🌧️ 장마 — 채비를 안 해 비 오는 밤마다 기분이 깎인다', tab: 'sky', tone: 'warn' },
    { when: season, text: '☀️ 가뭄 — 이번 주 밭에 물을 대면 수확을 지킨다', tab: 'sky', tone: 'warn' },
    { when: `storm_in > 0 and not storm_ready and ${hurts}`, text: '⛈️ {storm_in == 1 ? "내일" : storm_day + "요일"} 폭우 — 단단히 해 두기', tab: 'sky', tone: 'warn' },
    { when: 'snow_a > dow', text: `🌨️ {${dayName('snow_a')}}요일부터 폭설 — 택배가 며칠 쉰다. {lack_feed > 0 ? "사료 " + lack_feed + "포대가 모자란다" : "사료는 넉넉하다"}`, tab: 'mail', tone: 'warn' },
  ];
  const notices = [
    // 장마와 가뭄은 wx_soon 한 칸을 같이 쓴다. 알림도 한 철에 한 통, 시작일이 바뀌면 다시 보낸다.
    { id: 'wx_rain', room: 'coop', when: 'wx_soon != ""', key: 'wx_from', go: 'sky', title: '{wx_soon} 예보',
      text: `{${WHEN}}부터 {(wx_to - wx_from + 1) / 7}주쯤 {wx_soon == ${Q(RAIN)} ? "비가 잦겠습니다." : "비 소식이 없습니다."}\n`
        + `{wx_soon == ${Q(RAIN)} ? (${hurts} ? "이불과 빨래를 미리 말리고 습기 막을 것을 챙겨 두세요." : "우산만 챙겨 두시면 됩니다.") + " 비 오는 날은 빗물을 받아 수도비가 안 나옵니다."`
        + ` : (${hurts} ? "물값이 오르고 밭이 마릅니다. 창고에 식수를 남겨 두면 밭에 댈 수 있습니다." : "밭은 저희 저수지 물로 버틸 수 있습니다.") + " 식수는 평소보다 비싸게 사겠습니다."}` },
    { id: 'wx_storm', room: 'coop', when: `${SUN} and wx_storm > 0`, key: 'week', go: 'sky', title: '{storm_day}요일 폭우', text: `바깥일과 나들이는 다른 날로 미루세요.{${hurts} ? " 창고 지붕과 배전반을 미리 단단히 해 두시면 피해가 없습니다." : ""}` },
    { id: 'wx_snow', room: 'coop', when: `${SUN} and snow_a > 0`, key: 'week', go: 'mail', title: '폭설 예보', text: `{${dayName('snow_a')}}요일부터 {${dayName('snow_z')}}요일까지 큰눈이 옵니다.\n배송은 {${dayName('snow_a')}}요일 아침까지만 나갑니다. 사료를 넉넉히 들여 두세요. 이번 주 연료는 비싸게 사겠습니다.` },
  ];
  const counts = [
    { label: '장마 시작', icon: '🌧️', in: 'wx_in', when: `wx_soon == ${Q(RAIN)}` }, { label: '장마 끝', icon: '🌧️', in: 'wx_to - elapsed', when: on(RAIN) },
    { label: '가뭄 시작', icon: '☀️', in: 'wx_in', when: `wx_soon == ${Q(DRY)}` }, { label: '가뭄 끝', icon: '☀️', in: 'wx_to - elapsed', when: on(DRY) },
  ];

  return { vars, derived, actions, events, NIGHT, directives, tab, todo, notices, counts, line: '{wx_say != "" ? "철과 큰 날씨: " + wx_say : ""}', price: { 식수: `(${on(DRY)} ? ${W.dry.price} : 0)`, 연료: `(snow_week ? ${W.snow.price} : 0)` } };
}
/** sayHard의 글({식} 하나거나 그냥 글) → 식 */
const asText = (s) => (/^\{.*\}$/s.test(s) ? `(${s.slice(1, -1)})` : Q(s));

module.exports = { buildWeather, PLAIN, RAIN, DRY };
