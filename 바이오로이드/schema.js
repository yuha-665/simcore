'use strict';
// 바이오로이드 타이쿤 스키마 — 인물표(people.js)와 숫자표(numbers.js)에서 찍어 낸다. 파일을 읽거나 쓰지 않는다.
// 시험과 저장은 tycoon-vars.js. 설계: docs/design-바이오로이드-세층-타이쿤.md §3 · 계획: docs/plans/2026-12-22-세층-2단계-바이오로이드.md
//
// 숫자는 시스템, 묘사는 LLM — 생산·재고·돈·합류는 🌙 하루 마감과 패널 버튼의 효과식만 움직인다.
const T = require('./numbers');
const SKIN = require('./skin');
const TOWN = require('./village');
const { buildEvents } = require('./events');
const { buildTalk } = require('./talk');
const { buildLive, NIGHT_SHOW, PROMO, promoPlus, promoSay } = require('./live');
const { buildFeats, VARS: FEAT_VARS, upSale } = require('./feats');
const { buildPapers } = require('./papers');
const { buildShop, ITEMS } = require('./shop');
const { buildDays } = require('./days');
const { buildWeather } = require('./weather');
const { buildTown } = require('./town');
const { buildBond } = require('./bond');
const { buildDate } = require('./date');
const { buildVow } = require('./vow');
const { buildStory, ALWAYS } = require('./story'), { buildWork } = require('./work'), { buildCollect } = require('./collect'), { buildYearbook } = require('./yearbook');
const { buildFolk } = require('./folk'), { buildGames } = require('./games'), { buildOrders } = require('./orders');
const { buildCraft, join: dots } = require('./craft');
const { buildUnlock } = require('./unlock');
const { buildBirth } = require('./birth'), { buildYearend } = require('./yearend');
const { buildPaper } = require('./paper'), { buildPlanet, sold: planetSold } = require('./planet'), { buildVoyage, PLACES: STARS, MARKS: STAR_DAYS, TRIP, gone, near } = require('./voyage');
const { buildStart } = require('./start');
const LV = require('./level'), { byHard, sayHard, onlyIf, rentSay } = LV;   // 난이도 넷

// ── 품목 ── v 재고 변수, val 창고에 든 값(등급대로 쌓은 판매가 합), unit 단위
const GOODS = {
  우유: { v: 'milk', val: 'milk_val', unit: '병' },
  꿀: { v: 'honey', val: 'honey_val', unit: '병' },
  술: { v: 'liquor', val: 'liquor_val', unit: '병' },
  식수: { v: 'water', val: 'water_val', unit: 'L' },
  연료: { v: 'fuel', val: 'fuel_val', unit: 'kg' },
};
const GOOD_ICON = { 우유: '🥛', 꿀: '🍯', 술: '🍶', 식수: '💧', 연료: '🪵' };
// ── 재료 · 요리 ── 밭 구획에 심는 것 셋 + 목장의 계란과 고기. 짝(재료 → 생산품)과 요리 표는 numbers.js
const CROPS = { 콩: 'bean', 사탕무: 'beet', 채소: 'veg' }, LARDER = { ...CROPS, 계란: 'egg', 고기: 'meat' };
const PLAIN = '사료', EMPTY = '비움', DISHES = Object.entries(T.dishes), COOK_DAYS = ['월', '화', '수', '목', '금', '토'];
const PLOTS = T.field.plots.map((_, i) => `plot_${i + 1}`), plotLv = (i) => T.field.open.findIndex((n) => n > i);   // plotLv = 그 구획이 열리는 밭 단계
// 우리 — 목장 단계마다 하나. 무엇을 많이 거둘지 고른다(처음부터 있는 암탉 두 마리는 우리 밖)
const PENS = T.ranch.pens.map((_, i) => `pen_${i + 1}`), PEN = ['계란', '반반', '고기'], PEN_ICON = ['🐔', '🦆', '🦃'];
const JOBS = [...Object.keys(GOODS), '농장', PROMO];   // 홍보 = 만드는 대신 방송으로 구독자를 모은다(live.js)
const REST_DAYS = { '0일': [], '1일': ['목'], '2일': ['수', '토'], '3일': ['화', '목', '토'] };
const RESULTS = ['—', '특급', '상급', '보통', '하급', '불량'];
// ── 숙련도 ── 반나절 단위로 쌓는다(소질이 맞으면 1.5배라). 표는 numbers.js의 skill
const SKILL = { ...T.skill, at: T.skill.at.map((d) => d * 2), step: 2, quick: T.skill.fast * 2 }, SKILL_TOP = SKILL.at[SKILL.at.length - 1], SKILL_LAST = SKILL.at.length - 1, XP_MAX = Math.max(...LV.NAMES.map((n) => LV.ALL[n].xp));
const FEST = '축제';   // 광장 축제에 간 날 — 다 같이 일을 쉰다(events.js)
const HOLI = '휴일';   // 명절과 기념일 — 다 같이 쉰다(days.js)
// 다른 행성에 여행을 간 날 — TRIP(voyage.js). 그 사람만 일을 쉰다
const TUNE = '재조정';   // 배양조에 들어가 있는 날 — 쉬는 날과 같지만 나들이는 못 간다
// ── 배양조 ── 배합 다섯과 소질(그 품목의 숙련도가 빨리 쌓인다). 표는 numbers.js의 tank
const MIX = Object.entries(T.tank.mix).map(([name, crop]) => ({ name, crop, job: T.pair[crop] })), RAW = '없음';

// 장소 · 날씨 ↔ 배경 그림 이름(bg.<장소>.<시간>.<날씨>)의 낱말 — S.vn.bg가 쓴다
const LOCATION_BG = {
  '배양조 구역': 'tanks', '정제 설비': 'refinery', '생산실': 'production', '보일러실': 'boiler', '창고': 'warehouse',
  '관리 사무실': 'office', '숙소': 'quarters', '부엌': 'kitchen', '밭': 'farm', '닭장': 'coop', '차고': 'garage',
  '하역장': 'dock', '진입로': 'road', '밀브룩': 'millbrook',
  '욕실': 'bath', '휴게실': 'lounge',
};
const STAR_BG = Object.fromEntries(STARS.map((p) => [p.at, p.w]));   // 다른 행성 다섯 곳 — 낮과 밤, 맑은 그림만 있다(저녁은 낮 그림)
const STAR_FEST = Object.fromEntries(STARS.map((p) => [p.at, [{ word: `${p.w}_fest`, when: p.shown }, { word: p.w, when: 'true' }]]));   // 축제에 간 날은 축제 그림 한 장(시간과 날씨가 없는 이름)
const WEATHER_BG = { 맑음: 'clear', 흐림: 'cloudy', 비: 'rain', 눈: 'snow' };
// 그림이 실내인 곳 — 무대에 비와 눈이 안 내린다. 이름이 아니라 그림을 보고 정했다(닭장 · 차고는 실내, 정제 설비는 건물 밖). 밀브룩 쪽은 village.js의 in
const INDOOR = ['배양조 구역', '생산실', '보일러실', '창고', '관리 사무실', '숙소', '부엌', '닭장', '차고', '욕실', '휴게실', ...TOWN.LIST.filter((p) => p.in).map((p) => p.name), ...STARS.map((p) => p.at)];   // 다른 행성(voyage.js)에는 밀브룩의 비와 눈이 안 내린다

// 표정 → 무대 효과(S.vn.fx.mood). 톡 튀기 · 흔들기 · 다가오기 · 가라앉기. 여기 없는 표정은 가만히 있는다 — 자주 나오는 표정(smile · curious …)은 넣지 않는다, 말할 때마다 흔들리면 금방 질린다
const MOOD = {
  pop: ['surprised', 'joyful', 'eureka'], shake: ['angry', 'scared'],
  close: ['embarrassed', 'flustered', 'acting_coy', 'lovestruck'], sink: ['sad', 'depressed', 'guilty', 'crying_with_eyes_open', 'exhausted'],
};
// 표정 소리 (v1.43.0) — 소리/의 mp3 이름 ↔ 표정. 움직이는 표정 열넷에만. 소리는 유저가 고른 것(2026-12-23), 짝은 여기서 바꾼다
const SOUND = {
  se_bounce: ['surprised'], se_happy: ['joyful'], se_idea: ['eureka'], se_anger: ['angry'], se_scare: ['scared'], se_fluster: ['flustered', 'embarrassed'],
  se_sparkle: ['lovestruck', 'acting_coy'], se_droop: ['depressed', 'guilty'], se_sigh: ['exhausted'], se_tear: ['sad', 'crying_with_eyes_open'],
};

const WORKS_SHOWN = ['upg_field', 'upg_ranch', 'upg_craft', 'upg_tank'];   // 현황의 [공장] 줄에 이미 있는 시설
const SUN = 'weekday == "일"', NO_RENT = '(prep or free_weeks > 0)';   // NO_RENT = 이자가 없는 때(인수하고 첫 4월)
// 배경음악 (v1.46.0) — 소리/배경음악/의 mp3. 위에서부터 처음 맞는 곡. 곡은 유저가 골랐다(2026-12-24, 모두 PeriTune · 출처.txt)
//   낮은 사흘, 밤은 이틀에 한 번씩 돌아간다 — 낮 곡 하나가 응답의 절반을 넘게 차지했다. 날이 바뀔 때만 바뀌니 읽는 도중에는 그대로다(밤은 새벽 다섯 시까지 한 밤)
//   힘든 날 = 평일에 공과금이 밀려 있거나(이자와 한 단추로 낸다) 누가 쓰러져 있는 낮. 갚거나 일어나면 돌아온다
//   둘만의 시간 = 행위 그림이 나온 때부터 그 글이 끝날 때까지. 담당 일(채취)의 그림은 일과라 안 바꾼다(PRODUCE)
const tunes = (people, pictures, works) => {
  const drawn = people.filter((p) => pictures[p.key]?.scene?.length), day = 'hour >= 5 and hour < 17', far = 'vy_on != ""', at = (list) => `(${list.map((p) => `location == ${JSON.stringify(p.name)}`).join(' or ')})`;
  const down = people.map((p) => `(${p.id}_in and ${p.id}_down > 0)`).join(' or ');
  return [
    ...(drawn.length ? works.map(([tail, skip]) => ({ name: 'bgm_close', when: 'not cast_on', packs: drawn.map((p) => p.key + tail), skip })) : []),
    { name: 'bgm_night', when: 'cast_on and cast_show == "ASMR"' }, { name: 'bgm_close', when: `cast_on and cast_show == ${JSON.stringify(NIGHT_SHOW)}` },   // 작은 소리로 하는 방송과 심야 방송은 조용한 곡
    { name: 'bgm_live', when: 'cast_on' },
    { name: 'bgm_start', when: `elapsed == 0 and ${day}` },   // 인수하는 날 — 프롤로그와 게임 방법. 일요일이라 그냥 두면 장터 곡이 나온다
    { name: 'bgm_town', when: `day_kind == "festival" and ${day}` }, { name: 'bgm_trip', when: `day_kind == "holiday" and ${day}` },   // 축제와 휴일의 낮
    ...STARS.map((p) => ({ name: p.fest.tune, when: `vy_on == ${JSON.stringify(p.name)} and ${p.shown}` })),   // 행성 축제 — 축제 그림이 걸려 있는 동안
    ...STARS.map((p) => ({ name: p.tune, when: `vy_on == ${JSON.stringify(p.name)} and hour >= 5 and hour < 20` })), { name: 'bgm_night', when: far },   // 다른 행성 — 낮과 저녁은 그곳의 곡, 밤은 밤 곡. 밀브룩의 날씨와 상관없다
    { name: 'bgm_rain', when: 'weather == "비"' },
    { name: 'bgm_night2', when: `not (${day}) and (hour < 5 ? elapsed + 1 : elapsed) % 2 == 1` },
    { name: 'bgm_night', when: `not (${day})` },
    { name: 'bgm_winter', when: 'weather == "눈"' },
    { name: 'bgm_trip', when: at(TRIPS) },
    { name: 'bgm_town', when: `${SUN} or ${at(TOWN.LIST)}` },
    { name: 'bgm_hard', when: `owed > 0 or ${down}` },
    { name: 'bgm_winter', when: 'month == 12 or month <= 2' },
    { name: 'bgm_day2', when: 'elapsed % 3 == 2' },
    { name: 'bgm_day3', when: 'elapsed % 3 == 0' },
    { name: 'bgm_day' },
  ];
};
// ── 날씨 ── 한 주 예보 · 기온이 몸에 닿는 만큼. 표는 numbers.js의 sky
const SKY = T.sky, WEEK = ['월', '화', '수', '목', '금', '토', '일'], DAY7 = [1, 2, 3, 4, 5, 6, 7], BAND = Object.fromEntries(SKY.bands.map((b) => [b.name, b]));
const BODY_NOTE = {
  폭염: '높은 체온에 무더위가 겹쳐 다들 축 처진다. 그늘과 찬물을 찾는다', 더움: '몸의 열이 잘 안 빠져 땀이 많고 금방 나른해진다', 포근함: '지내기 무난한 날이다',
  선선함: '몸의 열이 알맞게 식어 움직임이 가볍다', 추움: '사람이라면 껴입을 날씨지만 높은 체온 덕에 맨몸으로도 버틴다', 한파: '높은 체온으로도 버겁다. 보일러와 난로 곁에 모인다',
};
/** 이번 주에 아직 안 지난 날인가 — 일요일엔 다음 한 주 전부 */
const ahead = (k) => `dow == 0 or ${k} >= dow`;
// ── 시세 ── 달마다 둘이 오르고 둘이 내린다(평화는 하나만 내리고, 지옥은 일요일마다 더 크게). 값은 그대로 화면 글이다
const FLAT = '평소 값', NONE = '없음', signed = (n) => (n < 0 ? `−${-n}` : `+${n}`);
const choose = (list, n) => (n === 0 ? [[]] : list.flatMap((x, i) => choose(list.slice(i + 1), n - 1).map((r) => [x, ...r])));
const swingOf = (h, j) => h.swing?.[j] ?? T.goods[j].swing;
const marketsOf = (h) => choose(Object.keys(GOODS), h.up).flatMap((up) => choose(Object.keys(GOODS).filter((j) => !up.includes(j)), h.down)
  .map((down) => ({ up, down, text: [...up.map((j) => `${j} ${signed(swingOf(h, j))}`), ...down.map((j) => `${j} ${signed(-swingOf(h, j))}`)].join(' · ') })));
const MARKETS_BY = Object.fromEntries(LV.NAMES.map((n) => [n, marketsOf(LV.ALL[n])])), MARKETS = MARKETS_BY[LV.NORMAL], MARKET_ALL = [...new Set(Object.values(MARKETS_BY).flat().map((m) => m.text))];
const WEEKLY = onlyIf((h) => h.weekly), MARKET_ROLL = `rand(1, ${byHard((h, n) => MARKETS_BY[n].length)})`;
// 주문하는 곳 — 밀브룩에 이미 있는 이름만 쓴다(lore.js)
const BUYERS = { 우유: '섹터 7 협동조합', 꿀: '섹터 7 협동조합', 술: '브램 머서의 잡화점', 식수: '섹터 7 협동조합', 연료: '섹터 7 협동조합' };
const Q = (s) => JSON.stringify(s);
const BILLS = [['water', '수도'], ['power', '전기'], ['heat', '연료비']];
// 정산서 줄 — 앞 다섯은 수입, 다음 넷은 지불, 마지막(원금)은 순수익 밖
const BOOK = [['sell', '출하'], ['craft', '가공품'], ['promo', '방송 덤'], ['order', '납품 보너스'], ['etc', '마을 · 그 밖'], ['int', '이자'], ['bill', '공과금'], ['feed', '사료'], ['gift', '간식 · 용품'], ['prin', '원금']], IN = ['sell', 'craft', 'promo', 'order', 'etc'], OUT = ['int', 'bill', 'feed', 'gift'];
/** [[하한, …값], …] → 겹친 3항식. i = 값 자리, f = 다듬기 */
const steps = (table, x, i = 1, f = (v) => v) => table.slice(0, -1).reduceRight((rest, r) => `(${x} >= ${r[0]} ? ${f(r[i])} : ${rest})`, String(f(table[table.length - 1][i])));
/** 이/가 — 받침이 있으면 이 */
const iga = (name) => name + ((name.charCodeAt(name.length - 1) - 0xac00) % 28 > 0 ? '이' : '가');
const pct = (v) => Math.round(v * 100);
/** 단계 변수로 고르기 — [0, 1, 2, 3] → 3항식 */
const byLevel = (list, x) => list.slice(1).reduceRight((rest, v, i) => `(${x} == ${i + 1} ? ${v} : ${rest})`, String(list[0]));
/** 품목 변수로 고르기 — f(품목, 품목표) → 식 */
const byGood = (x, f, other) => Object.entries(GOODS).reduceRight((rest, [j, g]) => `(${x} == ${Q(j)} ? ${f(j, g)} : ${rest})`, String(other));
/** 요리 이름으로 고르기 — 값이 0인 요리는 식에서 뺀다 */
const byDish = (x, f) => DISHES.map(([k, d]) => [k, f(d, k)]).filter((r) => r[1]).reduceRight((rest, [k, v]) => `(${x} == ${Q(k)} ? ${v} : ${rest})`, '0');
/** 요리 효과 · 요리 한 줄(재료 → 효과). 별미는 안 들어간 품목이 준다 */
const upSay = (d) => [...Object.entries(d.up).map(([j, n]) => `${j} ${signed(n)}`), ...(d.mood ? [`기분 +${d.mood}`] : []), `포만 +${d.fill}`].join(' · ');
const dishSay = (d) => `${Object.keys(d.need).join(' · ')} → ${upSay(d)}`;
const DISH_GROUP = ['재료 한 가지', '재료 두 가지', '재료 세 가지', '별미 — 안 들어간 품목 담당은 덜 만든다'];
/** 기온으로 고르기 — f(구간) → 식 */
const byTemp = (x, f) => SKY.bands.slice(0, -1).reduceRight((rest, b) => `(${x} >= ${b.lo} ? ${f(b)} : ${rest})`, String(f(SKY.bands[SKY.bands.length - 1])));
/** 깎이는 만큼만 숙소가 덜어 준다 */
const bear = (n) => (n < 0 ? `min(0, ${n} + upg_quarters * ${SKY.shield})` : String(n));
const isAt = (names) => names.map((n) => `trip == ${Q(n)}`).join(' or ');
/** 이름으로 고르기 — [[이름, 식], …] */
const byName = (x, rows, other) => rows.reduceRight((rest, [name, e]) => `(${x} == ${Q(name)} ? ${e} : ${rest})`, String(other));
const eul = (name) => name + ((name.charCodeAt(name.length - 1) - 0xac00) % 28 > 0 ? '을' : '를');
// ── 밀브룩 ── 구역 넷(Lv 0~5) · 장소 26곳(village.js) · 쉬는 날 나들이(자연 · 휴양 장소만)
const ZONES = Object.entries(TOWN.ZONES).map(([key, z]) => ({ key, ...z, top: T.cost[key].length }));
const TRIPS = TOWN.LIST.filter((p) => p.name in T.trip.mood).map((p) => ({ ...p, been: `been_${p.w}`, mood: p.name === '놀이공원' ? `(town_leisure >= 5 ? ${T.trip.mood[p.name] + T.trip.night} : ${T.trip.mood[p.name]})` : String(T.trip.mood[p.name]) }));
/** 그 구역 lv단계에서 새로 생기는 것 */
const opensAt = (key, lv) => (T.places[key][lv].length ? T.places[key][lv].join(' · ') : '놀이공원 야간 개장');
// 태블릿 판의 조각 — 도트 글자 · 판 한 장 · 판 묶음 · 가로로 나란히. 다른 모듈에도 건넨다(planet.js)
const led = (text, cls = '') => `<b class="sct-led${cls ? ' ' + cls : ''}">${text}</b>`;
const board = (title, body) => `<div class="sct-bd">${title ? `<h4>${title}</h4>` : ''}${body}</div>`;
const boards = (...parts) => `<div class="sct-bds">${parts.join('')}</div>`;
const cols = (...parts) => `<div class="sct-cols">${parts.join('')}</div>`;
const LIT = { led, board, boards, cols };
/** 1부터 굴린 눈으로 글 고르기 */
const byRoll = (list, x) => list.slice(0, -1).reduceRight((rest, v, i) => `(${x} == ${i + 1} ? ${Q(v)} : ${rest})`, Q(list[list.length - 1]));

/**
 * @param people 인물표에서 그림이 있는 사람만 (첫 사람은 start)
 * @param pics { [key]: { face: [값…], scene: [값…] } } — 번호와 앞 두 칸(인물·의상)을 뗀 값
 * @param more { faces?: Set, growSlots?: number } — growSlots는 배양비 표에 실을 칸 수(기본은 전체). faces — 놀이판이 번호로 부를 수 있는 얼굴 그림 이름(안 주면 에셋-이름.json 전부). 공개용 17인판이 두 카드에 다 있는 것만 넘긴다
 */
function buildSchema(people, pics, more = {}) {
  const lead = people.find((p) => p.start) || people[0], cands = people;   // 첫 사람은 첫 화면에서 고른다(start_who) — lead는 처음 골라져 있는 사람일 뿐이고, 안 고른 사람은 누구든 배양할 수 있다
  const S = { simcore: '0.1', meta: { name: '바이오로이드 타이쿤' }, vars: [] };

  // ═══ 에셋 팩 ═══ 메인이 글 속에 태그를 쓴다. 메인 방식은 심코어가 이름을 고쳐 주지 않고 값 목록만 준다 —
  // 그래서 장면 값은 행위와 단계를 한 값으로 묶었다(따로 고르게 하면 없는 조합을 쓴다). 식구가 아닌 인물의 팩은 닫혀 있다.
  const PRODUCE = [['우유', ['hand_milking', 'nipples_tweaked.normal']], ['꿀', ['female_ejaculation', 'masturbation.cum']], ['식수', ['pee']], ['연료', ['bowel_movements']], ['술', ['alcohol']]];
  // 행위 팩은 사람마다 둘 — 첫 화면의 [스캇 표현](start.js의 scat_on)이 한쪽만 연다. 끄면 연료 그림이 목록에서 빠지고 SOFT의 그림이 그 자리에 선다. 바뀌는 것은 그림뿐, 묘사 지시는 안 넣는다(유저 2026-12-28)
  const SOFT = { bowel_movements: 'anal_beads' }, soften = (vals) => vals.map((v) => SOFT[v] || v);
  const ACTS = [{ tail: '_scene', open: 'scat_on', list: (l) => l, job: (l) => l }, { tail: '_scene_off', open: 'not scat_on', list: (l) => l.filter((v) => !(v in SOFT)), job: soften }];
  const gate = (p) => ({ when: `${p.id}_in` });
  S.assets = {
    by: 'main',
    packs: people.flatMap((p) => {
      const pic = pics[p.key];
      const base = [{ id: 'who', label: '인물', values: [p.key] }, { id: 'outfit', label: '의상', values: [p.outfit], fallback: p.outfit }];
      const src = (dir) => `${dir} — 바이오로이드/에셋-이름.json`;
      const packs = [{
        id: `${p.key}_face`, source: src(p.face), sep: '.', format: '<img="{name}">', ...gate(p),
        usage: `${p.name} 등장·대사마다 그 대화문 바로 윗줄에 1장 — 지금 표정으로. 못 고르겠으면 default.`,
        slots: [...base, { id: 'emotion', label: '표정', values: pic.face, fallback: pic.face.includes('default') ? 'default' : pic.face[0] }],
      }];
      if (pic.scene.length) for (const A of ACTS) {
        const acts = A.list(pic.scene), made = PRODUCE.map(([job, vals]) => [job, A.job(vals).filter((v) => acts.includes(v))]).filter((x) => x[1].length).map(([job, vals]) => `${job} ${vals.join('·')}`).join(', ');
        packs.push({
          id: p.key + A.tail, source: src(p.scene), sep: '.', format: '<img="{name}">', when: `${p.id}_in and ${A.open}`,
          // 이름은 목록 값 그대로 — 단계 없이 적으면 모델이 없는 이름을 써서 그림이 안 뜬다
          usage: `생산·관계 장면이면 표정 대신 그 행위 1장, 이름은 목록 그대로. ${made}. 끝말 normal·hard·cum은 강도.`,
          slots: [...base, { id: 'act', label: '행위', values: acts, fallback: acts.includes('pillow_talking') ? 'pillow_talking' : acts[0] }],
        });
      }
      return packs;
    }),
  };

  // ═══ 변수 ═══
  S.time = { start: '2187-04-01 08:00', advance: 'explicit', calendar: 'gregorian', expose: ['date', 'clock', 'weekday', 'season', 'year', 'month', 'dom', 'hour', 'minute', 'elapsed'] };   // year — 생일을 적는 데
  const int = (id, label, init, min, max, extra = {}) => ({ id, label, type: 'int', init, min, max, ...extra });
  const enm = (id, label, values, init, extra = {}) => ({ id, label, type: 'enum', enum: values, init, ...extra });
  const Q1 = { quiet: true };   // 장부용 — 굴림·값 누계처럼 변화 카드에 뜨면 소음인 것
  // 🔓 차례로 열리는 앱 — unlock.js. 숙련도 앱은 누군가의 등급이 처음 오르면(모두 F가 아니게 되면) 열린다
  const UNLOCK = buildUnlock({ people, int, Q1, PROMO, skilled: people.map((p) => `(${p.id}_in and ${p.id}_ranks != ${Q(SKILL.names[0].repeat(Object.keys(GOODS).length))})`).join(' or ') });
  const LIVE = buildLive(people, { int, Q1, ready: UNLOCK.ready });   // 📡 라이브 방송 · 구독자 · 홍보 담당 — live.js
  const START = buildStart({ people, lead, MIX, RAW, Q, enm, Q1, icon: GOOD_ICON, C: SKIN.C, need: (j) => `${T.goods[j].order}${GOODS[j].unit}` });   // 🎮 첫 화면 · 게임 방법 — start.js · guide.js
  const VOW = buildVow({ people, int, Q1, SUN, places: { ...LOCATION_BG, ...STAR_BG }, shown: Object.fromEntries(STARS.map((p) => [p.at, [p.shown, `bg.${p.w}_fest`]])) });   // 💍 서약 — vow.js
  const BOND = buildBond({ people, iga, near, tie: VOW.tie });   // 💞 인연 — bond.js
  const FOLK = buildFolk({ people, iga, int, Q1, larder: LARDER });   // 🫂 식구 사이의 사건 — folk.js
  const DATE = buildDate({ people, int, Q1, SUN, folk: FOLK, outside: [...TOWN.LIST.map((p) => p.name), ...STARS.map((p) => p.at)] });   // 💐 데이트와 찾아오기 — date.js
  const VISIT = buildTown({ people, int, Q1, SUN, goods: GOODS, larder: LARDER, crops: Object.values(CROPS), items: ITEMS, trips: TRIPS });   // 🏘️ 마을에서 온 일 · 문 여는 날 — town.js
  const PLANET = buildPlanet({ int, enm, Q1, SUN, goods: GOODS, icons: GOOD_ICON, lit: LIT });   // 🪐 행성 시장 · 2부의 막 — planet.js
  const VOYAGE = buildVoyage({ people, int, Q1, SUN, folk: FOLK, lit: LIT });   // 🚀 행성 여행 — voyage.js
  const STORY = buildStory({ int, enm, Q1, more: PLANET.acts });   // 📜 물려받은 까닭과 1부 — story.js
  const WORK = buildWork({ people, int, Q1, SUN });   // 🤝 같이 일하기 — work.js
  const DUN = buildCollect({ int, Q1, SUN });   // 📮 독촉장과 강제 징수 — collect.js
  const YEAR = buildYearbook({ people, int, Q1, jobs: JOBS, goods: GOODS, aired: LIVE.aired });   // 📇 사람마다의 한 해 기록 — yearbook.js
  const YE = buildYearend({ people, int, Q1, goods: GOODS, icons: GOOD_ICON });   // 🎊 송년회 — yearend.js
  const BIRTH = buildBirth({ people, int, Q1 });   // 🎂 생일과 100일의 저녁 — birth.js
  const GAMES = buildGames({ people, int, Q1, SUN, folk: FOLK, sale: VISIT.sale, byLevel, byRoll, ...(more.faces ? { faces: more.faces } : {}) });
  const SHOP = buildShop({ cake: BIRTH.shelf, more: [VOW.shelf, UNLOCK.shelf, ...GAMES.shelf], gear: [UNLOCK.item, ...GAMES.items], sale: VISIT.sale, tie: BOND.gift, people, lead, int, enm, Q1, SUN, hot: `temp >= ${BAND.더움.lo}`, cold: `temp < ${BAND.선선함.lo}` });   // 🛒 통신판매 — shop.js
  const WX = buildWeather({ people, int, Q1, SUN, crops: Object.values(CROPS) });   // 🌧️ 예보와 철 넷 — weather.js
  const CRAFT = buildCraft({ int, enm, Q1, SUN, goods: GOODS, promoPlus, promoSay });   // 🧀 가공실 — craft.js
  const PAPER = buildPaper({ people, int, Q1, SUN, goods: GOODS, icons: GOOD_ICON, openAt: (name) => TOWN.openWhen(TOWN.LIST.find((x) => x.name === name)), plant: `bg.${LOCATION_BG.하역장}.day.clear`, more: [...PLANET.facts, ...VOYAGE.facts] });   // 📰 주간 밀브룩 — paper.js
  const SIDE = buildOrders({ goods: GOODS, int, enm, Q1, byGood, lit: LIT, people });
  const DAYS = buildDays({ people, int, Q1, SUN, counts: [...WX.counts, SIDE.count], marks: [...VOW.marks, ...STAR_DAYS], square: TOWN.openWhen(TOWN.LIST.find((x) => x.name === '광장')), goods: GOODS });   // 📅 한 해의 축제 · 휴일 · 생일 — days.js
  const personVars = (p) => {
    const L = (s) => `${p.name} ${s}`, v = (s) => `${p.id}_${s}`;
    // 합류 전인 사람의 변수는 통째로 숨긴다 — 보조 요청에 이름이 새지 않게
    const hide = (list) => list.map((x) => (x.quiet ? x : { ...x, quiet: `not ${v('in')}` })), first = p === lead;
    return hide([
      { id: v('in'), label: L('합류'), type: 'bool', init: first },
      enm(v('job'), L('담당'), JOBS, first ? MIX[0].job : p.job),
      enm(v('rest'), L('쉬는 날'), Object.keys(REST_DAYS), p.rest),
      { id: v('week'), label: L('요일별 일'), type: 'list', init: [], maxItems: COOK_DAYS.length, itemMaxLength: 16, ...Q1 },   // 요일마다 바꾼 일("수:꿀") — 안 적은 날은 담당과 쉬는 날(rev 66)
      int(v('cond'), L('컨디션'), T.start.condition, 0, 100),
      int(v('sat'), L('포만'), T.full.start, 0, 100),
      int(v('mood'), L('기분'), T.start.mood, 0, 100),
      int(v('int'), L('친밀도'), 10, 0, 100, { desc: `매니저와 ${p.name}의 친밀도 — 다정한 대화·돌봄·관계 장면이면 +1~3, 무시·거친 대우면 −1~5. 변화가 없으면 적지 마라.` }), ...BOND.vars(p), ...VOW.personVars(p), ...DATE.personVars(p), ...FOLK.personVars(p),
      int(v('care'), L('오늘 돌봄'), 0, -5, T.heart.care, { ...Q1, desc: `오늘 하루 ${p.name}의 기분에 닿은 일 — 다정한 대화·칭찬·함께 보낸 시간이면 +1~3, 다툼·무시면 −1~5. 먹은 음식은 세지 마라(시스템 몫). 없으면 적지 마라.` }),
      int(v('down'), L('쓰러진 날'), 0, 0, T.body.faintDays, Q1),
      enm(v('did'), L('지난 하루'), ['—', '쓰러짐', '정산날', '휴식', FEST, TUNE, HOLI, TRIP, ...JOBS], '—', Q1),
      enm(v('apt'), L('소질'), [RAW, ...MIX.map((m) => m.name)], first ? MIX[0].name : RAW),   // 배양조의 배합이 정한다
      ...Object.entries(GOODS).map(([j, g]) => int(v(`sk_${g.v}`), L(`${j} 숙련`), 0, 0, SKILL_TOP * XP_MAX, Q1)),
      enm(v('res'), L('지난 품질'), RESULTS, '—', Q1),
      int(v('got'), L('지난 생산'), 0, 0, 999, Q1),
      int(v('frac'), L('덜 찬 병'), 0, 0, 99, Q1),   // 생산량이 줄어드는 난이도에서 하나가 못 되고 남은 몫(백분의) — 다음 날로 넘어간다
      int(v('r1'), L('불량 굴림'), 0, 0, 100, Q1),
      int(v('r2'), L('등급 굴림'), 0, 0, 100, Q1),
      int(v('r3'), L('특급 굴림'), 0, 0, 100, Q1),
      ...SHOP.personVars(p), ...DAYS.personVars(p), ...YEAR.personVars(p), ...LIVE.personVars(p),
    ]);
  };
  // 공용 먼저 — 보조 요청의 '시스템 관리 항목'은 앞에서부터 24개만 싣는다. 사람 변수가 앞서면 재고·돈이 밀려나고 합류 전 이름이 샌다
  S.vars = [
    ...LIVE.vars, ...FEAT_VARS,
    ...Object.entries(GOODS).flatMap(([job, g]) => [int(g.v, job, 0, 0, 9999, { format: `{v}${g.unit}` }), int(g.val, `${job} 값`, 0, 0, 999999, { format: '{v}cr', ...Q1 })]),
    int('feed', '사료', T.start.feed, 0, 9999, { format: '{v}포대' }),
    int('power', '전력', 60, 0, 100, { format: '{v}%' }),
    int('owed', '낼 공과금', 0, 0, 999999, { format: '{v}cr' }),   // 토요일 밤에 고지서가 나온다. 밀리면 쌓인다
    int('upg_refine', '정제실', 0, 0, T.cost.정제실.length),
    int('upg_boiler', '보일러', 0, 0, T.cost.보일러.length),
    int('upg_quarters', '숙소 단계', 0, 0, T.cost.숙소.length),
    int('upg_kitchen', '부엌 단계', 0, 0, T.cost.부엌.length),
    int('upg_store', '창고 단계', 0, 0, T.cost.창고.length),
    int('upg_craft', '가공실 단계', 0, 0, T.cost.가공실.length), ...CRAFT.vars,
    int('upg_field', '밭 단계', 0, 0, T.cost.밭.length),
    int('upg_ranch', '목장 단계', 0, 0, T.cost.목장.length),
    int('credits', '소지금', T.start.credits, -999999, 9999999, { format: '{v}cr' }),
    int('debt', '빚', T.start.debt, 0, 9999999, { format: '{v}cr' }), int('debt0', '처음 빚', 0, 0, 9999999, Q1),   // debt0은 시작할 때 채운다(START.begin). 0이면 v1.65까지 시작한 판 — debt_from이 3만으로 본다
    int('paid_now', '방금 갚은 원금', 0, 0, 9999999, Q1), int('batch', '방금 만든 몫', 0, 0, 999999, Q1),
    { id: 'interest_paid', label: '이번 주 이자 냄', type: 'bool', init: false },
    int('relief_owed', '구제 대출', 0, 0, 999999, { format: '{v}cr' }),   // 빚과 따로 — 이자는 없지만 갚을 때까지 투자를 못 한다
    int('relief_n', '구제 대출 횟수', 0, 0, T.relief.rates.length - 1, Q1), int('relief_calm', '대출 값이 돌아올 때까지', 0, 0, T.relief.calm, Q1),   // 쓸수록 비싸지고, 쉬면 처음 값으로
    int('free_weeks', '이자 없는 일요일', 0, 0, 9, Q1),   // 시작할 때 채운다(events의 begin) — 하던 판에는 0으로 들어가 이자가 그대로다
    int('late', '연체', 0, 0, 99, { format: '{v}회' }), ...DUN.vars,
    // 시세와 주문은 일요일 아침에 예고하고(_next) 그날 밤에 바뀐다 — 다음 주 배정을 짜는 자리에서 보이게
    enm('market', '시세', [FLAT, ...MARKET_ALL], FLAT),
    enm('market_next', '다음 달 시세', ['—', ...MARKET_ALL], '—', { quiet: 'market_next == "—"' }),   // 예고가 걷힐 때는 변화 카드에 안 띄운다
    enm('order_good', '납품 주문', [NONE, ...Object.keys(GOODS)], NONE),
    int('order_left', '주문 남은 양', 0, 0, 999),
    enm('order_next', '다음 주문', [NONE, ...Object.keys(GOODS)], NONE, { quiet: `order_next == ${Q(NONE)}` }),
    int('order_weeks', '주문 남은 일요일', 0, 0, T.order.every + 1, Q1),
    int('fame', '명성', 0, 0, 99999), LIVE.subs,
    ...[['tank', '배양조'], ['bath', '욕실'], ['lounge', '휴게실'], ['made', '생산실'], ['office', '사무실'], ['garage', '차고'], ['dock', '하역장']].map(([id, k]) => int(`upg_${id}`, `${k} 단계`, 0, 0, T.cost[k].length)),
    int('news_roll', '시세 · 주문 굴림', 0, 0, 100, Q1),
    int('deal_n', '방금 납품한 양', 0, 0, 9999, Q1),
    int('deal_val', '방금 납품한 값', 0, 0, 999999, Q1),
    // 배양조 — grow_* 는 탱크 안, *_pick 은 화면에서 고른 것(넣고 나서 바꿔도 탱크와 무관). 고르는 칸은 합류 전 이름을 담으니 숨긴다
    enm('grow_who', '배양조', ['없음', ...people.map((p) => p.name)], '없음'), enm('grow_mix', '탱크의 배합', ['—', ...MIX.map((m) => m.name)], '—', Q1), int('grow_left', '탱크 남은 밤', 0, 0, T.tank.grow, Q1),
    enm('tank_pick', '배양조에 넣을 사람', people.map((p) => p.name), lead.name, Q1), enm('mix_pick', '넣을 배합', MIX.map((m) => m.name), MIX[0].name, Q1),
    // 자급 — 재료 칸, 밭 구획마다 작물, 월~토 식단(안 바꾸면 다음 주에도 그대로)
    ...Object.entries(LARDER).map(([k, id]) => int(id, k, T.field.start[k], 0, T.field.max, { format: '{v}개' })),
    ...PLOTS.map((id, i) => enm(id, `밭 ${i + 1}구획`, [EMPTY, ...Object.keys(CROPS)], T.field.plots[i])),   // 아직 안 열린 구획에도 심겨 있다 — 열리는 날부터 센다
    ...PENS.map((id, i) => enm(id, T.ranch.pens[i], PEN, '반반')),
    ...COOK_DAYS.map((d, i) => enm(`menu_${i + 1}`, `${d}요일 요리`, [EMPTY, ...DISHES.map((x) => x[0])], ['콩 스튜', '콩 스튜', '사탕무 조림', '콩 스튜', '콩 스튜', '계란찜'][i])),   // 비운 날은 사료
    enm('ate', '지난 요리', ['—', PLAIN, ...DISHES.map((x) => x[0])], '—', Q1), int('meal', '방금 먹은 포만', 0, 0, 100, Q1),
    // 밀브룩 — 구역 단계, 쉬는 날 갈 곳(식단처럼 안 바꾸면 그대로), 가 본 곳('처음' 덤을 한 번만), 지난 나들이
    ...ZONES.map((z) => int(z.v, `${z.label} 구역`, 0, 0, z.top)),
    enm('trip', '쉬는 날 나들이', [EMPTY, ...TRIPS.map((p) => p.name)], TRIPS[0].name),
    ...TRIPS.map((p) => ({ id: p.been, label: `${p.name} 나들이 해 봄`, type: 'bool', init: false, ...Q1 })),
    enm('went', '지난 나들이', ['—', ...TRIPS.map((p) => p.name)], '—', Q1),
    // 랜덤 사건(events.js) — 오늘 축제에 감 · 사건이 난 요일(날이 바뀌면 '오늘' 항목이 잠긴다) · 그해 첫눈을 봤나
    { id: 'fest', label: '오늘 축제', type: 'bool', init: false, ...Q1 }, int('ev_dow', '사건 난 요일', 0, 0, 6, Q1), int('snow_seen', '첫눈', 0, 0, 2, Q1),
    enm('location', '장소', [...Object.keys(LOCATION_BG), ...TOWN.LIST.map((p) => p.name), ...STARS.map((p) => p.at)], '진입로', { desc: '장면이 다른 곳으로 옮겨 가면 바꾼다 — 목록의 이름 그대로. 옮기지 않았으면 적지 마라.' }),
    enm('weather', '날씨', Object.keys(WEATHER_BG), SKY.arrive[0]),
    int('temp', '기온', SKY.arrive[1], -60, 60, { format: '{v}°C' }),
    int('wx_roll', '날씨 굴림', 0, -100, 100, Q1), int('wx_week', '그 주 기온 치우침', 0, -20, 20, Q1),
    // 일주일 예보 — 월~일. 토요일 밤에 한꺼번에 굴리고 밤마다 하나씩 오늘이 된다(늘 맞는다)
    ...SKY.first.flatMap(([w, t], i) => [enm(`fw_${i + 1}`, `${WEEK[i]}요일 날씨`, Object.keys(WEATHER_BG), w, Q1), int(`ft_${i + 1}`, `${WEEK[i]}요일 기온`, t, -60, 60, Q1)]),
    ...DAYS.vars, ...BIRTH.vars, ...YE.vars, ...DATE.vars, ...VOW.vars, ...FOLK.vars, ...WX.vars, ...VISIT.vars, ...STORY.vars, ...WORK.vars, ...PLANET.vars, ...VOYAGE.vars,
    int('bought', '방금 산 개수', 0, 0, 9999, Q1),
    // 공과금 — acc_ 이번 주에 쌓인 것, due_ 지난 고지서의 내역
    ...BILLS.flatMap(([id, label]) => [int(`acc_${id}`, `${label}(쌓인 것)`, 0, 0, 99999, Q1), int(`due_${id}`, `${label}(고지서)`, 0, 0, 99999, Q1)]),
    // 정산서 — wk_ 이번 주, lw_ 지난주. 일요일 밤에 넘어간다
    int('net_best', '가장 많이 번 주', 0, 0, 9999999, Q1), int('wk_start', '이번 주 시작 소지금', T.start.credits, 0, 9999999, Q1), int('lw_inv', '지난주 투자', 0, 0, 9999999, Q1),
    ...BOOK.flatMap(([id, label]) => [int(`wk_${id}`, `이번 주 ${label}`, 0, -999999, 9999999, Q1), int(`lw_${id}`, `지난주 ${label}`, 0, -999999, 9999999, Q1)]),
    ...SHOP.vars, ...GAMES.vars, ...SIDE.vars, ...PAPER.vars, ...UNLOCK.vars,
    enm('difficulty', '난이도', [...LV.NAMES, ...Object.keys(LV.OLD)], LV.NORMAL),   // 끝의 옛 이름은 하던 판을 받아 주는 자리 — 첫 턴에 지금 이름이 된다
    ...START.vars,
    int('skip_min', '흐른 분', 0, 0, 1440, { desc: '이번 응답에서 흐른 시간(분) — 대화 몇 분, 일 한두 시간. 자정을 넘겨도 깨어 있으면 아직 그날 밤이다. 잠들어 이튿날이 되거나 밤을 새워 날이 밝으면 여기 적지 말고 day_passed로.' }),
    ...people.flatMap(personVars),
  ];

  // ═══ 파생 ═══
  const isNew = (x) => cands.map((p) => `(${x} == ${Q(p.name)} and not ${p.id}_in)`).join(' or ') || 'false';
  const joined = people.map((p) => `(${p.id}_in ? 1 : 0)`).join(' + ');
  const costOf = T.cost.사람.slice(0, more.growSlots);
  S.derived = [
    { id: 'week', label: '주차', expr: 'max(1, floor((elapsed - 1) / 7) + 1)', format: '{v}주차' },   // 4월 1일(일)은 1주차에 붙는다 — 주차는 월요일에 바뀐다
    ...START.derived,
    // 때 — 사람과 메인에겐 이것만 보인다. 분 단위 시계는 속에서 돌고 보조만 [지금]에서 본다.
    // 새벽은 없다 — 하루는 밤에서 멈추고 하루 마감이 이튿날 아침으로 넘긴다. 17·20시 경계는 VN 배경(S.vn.bg.times)과 같다
    { id: 'tod', label: '때', expr: 'hour < 5 ? "밤" : (hour < 11 ? "아침" : (hour < 14 ? "낮" : (hour < 17 ? "오후" : (hour < 20 ? "저녁" : "밤"))))' },
    { id: 'joined', label: '식구', expr: joined, format: '{v}명' },
    { id: 'grow_new', label: '배양 중(새 사람)', expr: isNew('grow_who') },
    { id: 'heads', label: '먹는 입', expr: 'joined + (grow_new ? 1 : 0)', format: '{v}명' },   // 재조정 중인 식구는 이미 셌다
    // 이자 — 빚이 처음 그대로일 때의 한 주 이자(rent_full)에 남은 몫을 곱한다. 처음 빚이 3만이던 판도 매주 같은 돈을 낸다
    { id: 'debt_from', label: '처음 빚', expr: `debt0 > 0 ? debt0 : (begun or elapsed >= 7 ? ${T.start.debtWas} : debt)`, format: '{v}cr' },
    // 여섯 자리라 세 자리마다 쉼표를 넣어 보인다 — 글에는 이것만 쓴다
    ...[['debt_say', '빚', 'debt'], ['debt_from_say', '처음 빚(글)', 'debt_from']].map(([id, label, v]) => ({ id, label, expr: `${v} >= 1000 ? floor(${v} / 1000) + "," + (${v} % 1000 < 10 ? "00" : (${v} % 1000 < 100 ? "0" : "")) + ${v} % 1000 : "" + ${v}`, format: '{v}cr' })),
    { id: 'rent_full', label: '처음 이자', expr: byHard((h) => { const [one, more] = [].concat(h.interest).map((r) => Math.round(T.start.debt * r)); return more == null ? one : `(joined <= 1 ? ${one} : ${more})`; }), format: '매주 {v}cr' },
    { id: 'interest', label: '이번 주 이자', expr: 'prep or free_weeks > 0 ? 0 : round(rent_full * debt / max(debt_from, 1))', format: '{v}cr' },
    { id: 'price_when', label: '시세가 가는 동안', expr: `(${WEEKLY}) ? "이번 주" : "이달"` },
    { id: 'xp_x', label: '숙련도에 드는 날 배수', expr: byHard((h) => h.xp) },
    // ── 날씨 ── 체온이 높아 더위에 약하고 추위는 웬만큼 버틴다. 숙소 단계가 깎이는 만큼을 덜어 준다
    { id: 'temp_band', label: '체감', expr: byTemp('temp', (b) => Q(b.name)) },
    { id: 'sky_work', label: '날씨 — 일한 날', expr: byTemp('temp', (b) => bear(b.work)) },
    { id: 'sky_rest', label: '날씨 — 쉰 날', expr: byTemp('temp', (b) => bear(b.rest)) },
    { id: 'sky_farm', label: '날씨 — 농장', expr: byTemp('temp', (b) => bear(b.work + b.farm)) },
    // ── 공과금 ── 날마다 쌓여 토요일 밤에 고지서가 나온다
    { id: 'day_water', label: '오늘 수도', expr: `weather == "비" ? 0 : heads * ${T.bill.water} * (1 + ${byTemp('temp', (b) => b.water)}) * wx_water` },
    { id: 'day_power', label: '오늘 전기', expr: `(day_id == "silence" and holiday) or spark_on ? 0 : ${T.bill.power}` },
    { id: 'day_heat', label: '오늘 연료비', expr: `max(0, ${byLevel(T.bill.heat, 'upg_boiler')} + ${byHard((h) => h.heat)}) + ${byTemp('temp', (b) => b.heat)} + wx_heat` },
    { id: 'bill_acc', label: '이번 주 공과금', expr: BILLS.map(([id]) => `acc_${id}`).join(' + '), format: '{v}cr' },
    ...DUN.derived,
    { id: 'dues', label: '이번 주 낼 돈', expr: 'rent_due + owed', format: '{v}cr' },
    { id: 'owed_say', label: '고지서', expr: `owed <= 0 ? "" : "수도 " + due_water + " · 전기 " + due_power + " · 연료비 " + due_heat + (owed > due_water + due_power + due_heat ? " · 밀린 것 " + (owed - due_water - due_power - due_heat) : "")` },
    ...[['hot_days', '폭염', (k) => `ft_${k} >= ${BAND.폭염.lo}`], ['warm_days', '더운 날', (k) => `ft_${k} >= ${BAND.더움.lo}`], ['cold_days', '한파', (k) => `ft_${k} < ${BAND.추움.lo}`], ['rain_days', '비', (k) => `fw_${k} == "비"`], ['snow_days', '눈', (k) => `fw_${k} == "눈"`]]
      .map(([id, label, f]) => ({ id, label: `남은 ${label}`, expr: DAY7.map((k) => `((${ahead(k)}) and ${f(k)} ? 1 : 0)`).join(' + '), format: '{v}일' })),
    { id: 'sky_week', label: '이번 주 날씨', expr: `wx_head + (hot_days + cold_days + warm_days + rain_days + snow_days == 0 ? "무난한 한 주" : (hot_days > 0 ? "폭염 " + hot_days + "일 " : (warm_days > 0 ? "더운 날 " + warm_days + "일 " : "")) + (cold_days > 0 ? "한파 " + cold_days + "일 " : "") + (rain_days > 0 ? "비 " + rain_days + "일 " : "") + (snow_days > 0 ? "눈 " + snow_days + "일" : ""))` },
    { id: 'sky_note', label: '날씨와 몸', expr: byTemp('temp', (b) => Q(BODY_NOTE[b.name])) },
    { id: 'tank_temp', label: '탱크 온도', expr: '8 + round(power * 0.12)', format: '{v}°C' },
    { id: 'paid_label', label: '이자 납입', expr: 'arrear > 0 ? "독촉장이 와 있음" : debt <= 0 ? "빚 없음" : (rent_full == 0 ? "이자 없는 빚" : (interest_paid ? "납입 ✓" : (interest > 0 ? "미납 — 일요일 장터에서" : "첫 이자는 5월 6일")))' },
    // 시세 — 창고에 든 값(등급대로)에 병마다 이달 오르내림을 얹는다. 만든 달이 아니라 파는 달의 시세다
    ...Object.entries(GOODS).flatMap(([job, g]) => {
      const widths = [...new Set(LV.NAMES.map((n) => swingOf(LV.ALL[n], job)))].flatMap((w) => [w, -w]);
      return [
        { id: `${g.v}_adj`, label: `${job} 시세`, expr: widths.reduceRight((rest, w) => `(has(market, ${Q(`${job} ${signed(w)}`)}) ? ${w} : ${rest})`, '0') + (WX.price[job] ? ` + ${WX.price[job]}` : '') + ` + ${VISIT.price[job]}` },   // 시세표의 글에서 그 품목의 오르내림을 읽는다. 가뭄의 식수 · 폭설의 연료는 웃돈이 붙고, 마을 소문(town.js)도 며칠 흔든다
        { id: `${g.v}_worth`, label: `${job} 팔면`, expr: `(${g.val} > 0 ? ${g.val} : ${g.v} * ${T.goods[job].price[1]}) + ${g.v} * ${g.v}_adj`, format: '{v}cr' },   // 값이 0이면 보통 값 — 식수와 연료에 값이 없던 판(v1.46까지)에서 넘어온 것
      ];
    }),
    // 등급 — 명성에서 나온다(안 내려간다). rank는 0부터, 다른 규칙이 문턱으로 써도 된다
    { id: 'rank', label: '등급 단계', expr: steps([...T.fame.at.keys()].reverse().map((k) => [T.fame.at[k], k]), 'fame') },
    { id: 'rank_name', label: '정제소 등급', expr: byLevel(T.fame.names.map(Q), 'rank') },
    { id: 'rank_next', label: '다음 등급까지', expr: `rank >= ${T.fame.at.length - 1} ? 0 : ${byLevel(T.fame.at.slice(1), 'rank')} - fame` },
    { id: 'order_base', label: '보통 주문 보너스', expr: `round((${byLevel(T.fame.bonus, 'rank')} + ${byLevel(T.office, 'upg_office')}) * ${byHard((h) => h.order)})`, format: '{v}cr' },
    { id: 'order_bonus', label: '주문 보너스', expr: `order_base * ${DAYS.feast.times('order_feast')}`, format: '{v}cr' },   // 대목 주문은 두 배
    { id: 'order_ask', label: '새 주문의 보너스', expr: `order_next != ${Q(NONE)} ? order_base * ${DAYS.feast.times('feast_next')} : order_bonus`, format: '{v}cr' },
    { id: 'order_floor', label: '대목 주문이 메워 주는 값', expr: `order_feast != "" ? max(0, 0 - ${byGood('order_good', (j, g) => `${g.v}_adj`, 0)}) : 0` },   // 시세가 내려가 있어도 평소 값
    { id: 'order_unit', label: '주문 단위', expr: byGood('order_good', (j, g) => Q(g.unit), '""') },
    { id: 'order_stock', label: '주문 품목 재고', expr: byGood('order_good', (j, g) => g.v, 0) },
    { id: 'order_due', label: '주문 기한', expr: `order_weeks <= 1 ? (${SUN} ? "오늘까지" : "이번 주 일요일까지") : (order_weeks == 2 ? "다음 주 일요일까지" : "다다음 주 일요일까지")` },
    { id: 'order_label', label: '납품 주문',
      expr: `order_good == ${Q(NONE)} ? "없음" : (order_left > 0 ? (order_feast != "" ? ${DAYS.feast.name('order_feast')} + " 대목 · " : "") + ${byGood('order_good', (j) => Q(`${BUYERS[j]} — ${j}`), '""')} + " " + order_left + ${byGood('order_good', (j, g) => Q(g.unit), '""')} + " 남음, " + order_due + " (다 채우면 +" + order_bonus + "cr)" : order_good + " 주문을 다 채웠다")` },
    { id: 'news', label: '소식', expr: `(market_next != "—" ? "다음 달 시세 " + market_next : "") + (market_next != "—" and order_next != ${Q(NONE)} ? " / " : "") + (order_next != ${Q(NONE)} ? "내일부터 " + (feast_next != "" ? ${DAYS.feast.name('feast_next')} + " 대목 주문 — " : "새 납품 주문 — ") + order_next + " " + ${byGood('order_next', (j, g) => Q(`${T.goods[j].order}${g.unit}`), '""')} + ", " + order_next_w + "주 안" + (feast_next != "" ? ", 보너스 두 배" : "") : "")` },
    ...Object.entries(GOODS).map(([job, g]) => ({ id: `${g.v}_cap`, label: `${job} 용량`, expr: byLevel(T.goods[job].store, 'upg_store') })),
    // ── 자급 ── 이번 주 남은 날의 식단을 차례로 따져 재료가 어디서 떨어지는지 미리 본다. 농장 담당이 거둘 몫과 토요일 수확은 안 센다
    { id: 'dow', label: '요일 번호', expr: COOK_DAYS.reduceRight((rest, d, i) => `(weekday == ${Q(d)} ? ${i + 1} : ${rest})`, '0') },
    { id: 'plots_open', label: '열린 구획', expr: byLevel(T.field.open, 'upg_field') },
    // plots 심은 구획 · low 그 가운데 장마에 젖는 낮은 구획 · walk 오늘 농장 담당이 도는 구획(날마다 이어서 돌아 모든 구획에 고루 간다) · got 오는 토요일에 거둘 것
    ...Object.entries(CROPS).flatMap(([k, id]) => {
      const count = (list, more) => list.map((p, i) => `(${p} == ${Q(k)}${plotLv(i) ? ` and upg_field >= ${plotLv(i)}` : ''}${more ? ` and ${more(i)}` : ''} ? 1 : 0)`).join(' + ');
      return [{ id: `${id}_plots`, label: `${k} 심은 구획`, expr: count(PLOTS) }, { id: `${id}_low`, label: `${k} 심은 낮은 구획`, expr: count(PLOTS.slice(0, T.field.low)) },
        { id: `${id}_walk`, label: `농장 담당이 거둘 ${k}`, expr: count(PLOTS, (i) => `(${i} + plots_open * 6 - dow * ${T.farm.walk}) % plots_open < ${T.farm.walk}`) },
        { id: `${id}_got`, label: `토요일에 거둘 ${k}`, expr: `${id}_plots * plot_grow - (wx_sat == "장마" ? ${id}_low : ${id}_plots) * (plot_grow - plot_got)` }];
    }),
    { id: 'plot_grow', label: '구획마다 거둠', expr: byLevel(T.field.grow, 'upg_field'), format: '{v}개' },
    ...[['meat', '고기', 0], ['egg', '계란', T.ranch.hen]].map(([id, k, base]) => ({ id: `ranch_${id}`, label: `매주 ${k}`, format: '{v}개',
      expr: [base, ...PENS.map((p, i) => `(upg_ranch >= ${i + 1} ? (${p} == ${Q(k)} ? ${T.ranch.each} : (${p} == "반반" ? ${T.ranch.each / 2} : 0)) : 0)`)].join(' + ') })),
    { id: 'ranch_feed', label: '새 먹이', expr: byLevel(T.ranch.feed, 'upg_ranch'), format: '{v}포대' },
    { id: 'ranch_name', label: '목장', expr: byLevel(['암탉 두 마리', ...T.ranch.birds.map((_, i) => T.ranch.birds.slice(0, i + 1).join(' · '))].map(Q), 'upg_ranch') },
    ...COOK_DAYS.flatMap((_, i) => {
      const k = i + 1, menu = `menu_${k}`, had = (id) => (i ? `${id}_after_${i}` : id), need = (g) => byDish(menu, (d) => d.need[g] || 0);
      return [
        { id: `cook_${k}`, label: `${COOK_DAYS[i]} 요리됨`, expr: `(dow == 0 or ${k} >= dow) and ${menu} != ${Q(EMPTY)} and upg_kitchen >= ${byDish(menu, (d) => d.lv)} and ${Object.entries(LARDER).map(([g, id]) => `${had(id)} >= ${need(g)} * joined`).join(' and ')}` },
        ...Object.entries(LARDER).map(([g, id]) => ({ id: `${id}_after_${k}`, label: `${COOK_DAYS[i]} 뒤 ${g}`, expr: `${had(id)} - (cook_${k} ? ${need(g)} * joined : 0)` })),
        { id: `menu_${k}_say`, label: `${COOK_DAYS[i]} 식단`, expr: `(dow > 0 and ${k} < dow) ? "지남" : (${menu} == ${Q(EMPTY)} ? ${Q(`${PLAIN} · 포만 +${T.fill.사료}`)} : (cook_${k} ? ${DISHES.reduceRight((rest, [n, d]) => `(${menu} == ${Q(n)} ? ${Q(upSay(d))} : ${rest})`, '""')} : (upg_kitchen < ${byDish(menu, (d) => d.lv)} ? "부엌 단계가 모자라 사료" : "재료가 모자라 사료")))` },
      ];
    }),
    ...Object.entries(GOODS).map(([j, g]) => ({ id: `on_${g.v}`, label: `이번 주에 ${eul(j)} 만듦`, expr: `(${COOK_DAYS.map((_, i) => `has(jobs_${i + 1}, ${Q(j)})`).join(' or ')}) ? 1 : 0` })),
    { id: 'on_any', label: '이번 주에 만드는 품목 수', expr: Object.values(GOODS).map((g) => `on_${g.v}`).join(' + ') },
    { id: 'menu_bad', label: '재료 모자란 날', expr: COOK_DAYS.map((_, i) => `((dow == 0 or ${i + 1} >= dow) and menu_${i + 1} != ${Q(EMPTY)} and not cook_${i + 1} ? 1 : 0)`).join(' + ') },
    { id: 'todo_line', label: '챙길 일', expr: [
      [`${SUN} and order_left > 0 and order_weeks <= 1`, '납품 주문이 오늘까지'], [FOLK.pledgeLast, '나들이 약속이 오늘까지'], [`${SUN} and dues > 0 and rent_full == 0`, '공과금 내기'], [`${SUN} and dues > 0`, '이자와 공과금 내기'], [`owed > 0 and not (${SUN})`, '공과금 밀림'], ['feed < feed_need', '오늘 사료 부족'], ['menu_bad > 0', '식단 재료 부족'],
    ].reduceRight((rest, [c, say]) => `(${c} ? ${Q(say)} : ${rest})`, '"없음"') },
    // ── 밀브룩 ──
    ...ZONES.map((z) => ({ id: `${z.v}_pay`, label: `${z.label} 수익`, expr: byHard((h) => byLevel(T.town[z.key].map((x) => Math.round(x * h.town)), z.v)), format: '{v}cr' })),
    { id: 'town_income', label: '마을 수익', expr: ZONES.map((z) => `${z.v}_pay`).join(' + '), format: '매주 {v}cr' },
    { id: 'town_sum', label: '구역 단계 합', expr: ZONES.map((z) => z.v).join(' + ') },
    { id: 'town_stage', label: '마을 단계', expr: steps([...T.stages.at.keys()].reverse().map((k) => [T.stages.at[k], k]), 'town_sum') },
    { id: 'town_name', label: '마을 모습', expr: byLevel(T.stages.names.map(Q), 'town_stage') },
    { id: 'open_places', label: '갈 수 있는 곳', expr: TOWN.LIST.filter((p) => !p.lv).map((p) => Q(p.name)).join(' + " · " + ') + TOWN.LIST.filter((p) => p.lv).map((p) => ` + (${TOWN.openWhen(p)} ? ${Q(' · ' + p.name)} : "")`).join('') },
    { id: 'trip_new', label: '처음 가는 곳', expr: TRIPS.map((p) => `(trip == ${Q(p.name)} and not ${p.been})`).join(' or ') },
    { id: 'trip_base', label: '나들이 기분(날씨 빼고)', expr: byName('trip', TRIPS.map((p) => [p.name, p.mood]), 0) },
    { id: 'trip_mood', label: '나들이 기분', expr: `not trip_go ? 0 : (weather == "비" and not (${isAt(SKY.trip.warmAt)}) ? floor(trip_base * ${SKY.trip.rain}) : trip_base) + (weather == "맑음" ? ${SKY.trip.sun} : 0) + (temp >= ${BAND.더움.lo} and (${isAt(SKY.trip.coolAt)}) ? ${SKY.trip.cool} : 0) + ((weather == "눈" or temp < ${BAND.선선함.lo}) and (${isAt(SKY.trip.warmAt)}) ? ${SKY.trip.warm} : 0) + (trip_new ? ${T.trip.first} : 0) + (trip_fresh ? ${T.trip.fresh} : 0) + ${byLevel(T.garage, 'upg_garage')}` },
    { id: 'trip_go', label: '나들이를 감', expr: `trip != ${Q(EMPTY)} and not trip_off` },
    { id: 'trip_left', label: '안 가 본 나들이 장소', expr: TRIPS.map((p) => `(${TOWN.openWhen(p)} and not ${p.been} ? 1 : 0)`).join(' + ') },
    { id: 'trip_label', label: '쉬는 날', expr: `trip == ${Q(EMPTY)} ? "숙소에서 쉼" : (trip_off ? (snow_shut ? "길이 막혀 숙소에서 쉼" : "폭우라 숙소에서 쉼") : trip + " 나들이")` },
    { id: 'town_min', label: '가장 싼 투자', expr: byHard((h) => `min(${ZONES.map((z) => byLevel([...T.cost[z.key].map((x) => T.priced(x, h.cost)), 999999], z.v)).join(', ')})`) },
    { id: 'spare_cash', label: '낼 것 빼고 남는 돈', expr: 'credits - dues - supply_cost' },
    { id: 'dish_today', label: '오늘 요리', expr: COOK_DAYS.reduceRight((rest, _, i) => `(dow == ${i + 1} and cook_${i + 1} ? menu_${i + 1} : ${rest})`, Q(PLAIN)) },
    // 끼니 — 하루 하나. 요리를 먹은 날은 사료가 안 들고, 탱크에서 자라는 새 사람은 늘 사료를 먹는다
    { id: 'feed_need', label: '오늘 드는 사료', expr: `(dish_today == ${Q(PLAIN)} ? joined : 0) + (grow_new ? 1 : 0)`, format: '{v}포대' },
    { id: 'meal_today', label: '오늘 끼니의 포만', expr: `dish_today == ${Q(PLAIN)} ? (feed >= feed_need ? ${T.fill.사료} : 0) : ${byDish('dish_today', (d) => d.fill)}` },
    // 이번 주 남은 날(일요일이면 다음 일요일까지) 요리를 안 먹는 날과 일요일, 새 먹이까지 — 거기서 가진 것과 오는 것을 뺀다
    { id: 'feed_week', label: '일요일까지 드는 사료', expr: `joined * (${COOK_DAYS.map((_, i) => `((dow == 0 or ${i + 1} >= dow) and not cook_${i + 1} ? 1 : 0)`).join(' + ')} + (dow == 0 ? 2 : 1)) + (grow_new ? (dow == 0 ? 8 : 8 - dow) : 0) + mouths * (dow == 0 ? 2 : 1)`, format: '{v}포대' },
    { id: 'lack_feed', label: '모자란 사료', expr: 'max(0, feed_week - feed - way_feed)' },
    { id: 'feed_price', label: '사료값', expr: byLevel(T.dock, 'upg_dock'), format: '{v}cr' },
    { id: 'supply_cost', label: '사료 채우는 값', expr: 'lack_feed * feed_price', format: '{v}cr' },
    { id: 'living_cost', label: '살림값', expr: 'supply_cost + owed', format: '{v}cr' },
    { id: 'relief_rate', label: '구제 대출 배수', expr: byLevel(T.relief.rates, 'relief_n') },
    { id: 'relief_cost', label: '구제 대출 값', expr: 'round(living_cost * relief_rate)', format: '{v}cr' },
    { id: 'relief_ok', label: '구제 대출 됨', expr: `${SUN} and living_cost > 0 and credits + round((craft_val + ${Object.values(GOODS).map((g) => `${g.v}_worth`).join(' + ')}) * (100 + cast_up) / 100) < living_cost` },
    { id: 'grow_cost', label: '배양값', expr: byHard((h) => byLevel([...costOf, ...costOf.slice(-1)].map((x) => T.priced(x, h.grow)), `min(joined, ${costOf.length}) - 1`)), format: '{v}cr' },
    { id: 'grow_all', label: '탱크 전체 밤', expr: `grow_left == 0 ? 0 : max(grow_left, grow_new ? ${T.tank.grow} : ${byLevel(T.tank.tune, 'upg_tank')})` },
    { id: 'grow_label', label: '배양조', expr: `grow_left > 0 ? grow_who + (grow_new ? " 배양 중" : " 재조정 중") + (grow_mix == "—" ? "" : "(" + grow_mix + " 배합)") + " — " + grow_left + "밤 남음" : "비어 있음"` },
    { id: 'tank_cold', label: '탱크 식음', expr: `power < ${T.tank.cold} and upg_tank == 0` },
    { id: 'pick_new', label: '고른 사람이 새 사람', expr: isNew('tank_pick') },
    { id: 'mix_need', label: '드는 재료', expr: `pick_new ? ${byLevel(T.tank.need.grow, 'upg_tank')} : ${byLevel(T.tank.need.tune, 'upg_tank')}`, format: '{v}개' },
    { id: 'mix_have', label: '넣을 수 있는 재료', expr: byName('mix_pick', MIX.map((m) => [m.name, LARDER[m.crop]]), 0), format: '{v}개' },
    { id: 'mix_ok', label: '재료가 됨', expr: 'mix_have >= mix_need' },
    { id: 'mix_pay', label: '넣을 재료', expr: `${byName('mix_pick', MIX.map((m) => [m.name, Q(m.crop)]), '""')} + " " + mix_need + "개"` },
    { id: 'tune_say', label: '재조정 기간', expr: byLevel(T.tank.tune.map((n) => Q(`${WEEK.slice(0, n - 1).join('·')}를 탱크에서 쉬고 ${WEEK[n - 1]}요일 아침에 나온다`)), 'upg_tank') },
    // 정산서 — 수입 − 지불 = 순수익. 투자는 남은 돈에서 거꾸로 센다(시설 · 마을 · 배양은 엔진이 돈을 바로 뺀다)
    ...['wk', 'lw'].flatMap((w) => [{ id: `${w}_in`, label: '수입', expr: IN.map((k) => `${w}_${k}`).join(' + ') }, { id: `${w}_out`, label: '지불', expr: OUT.map((k) => `${w}_${k}`).join(' + ') }, { id: `${w}_net`, label: '순수익', expr: `${w}_in - ${w}_out` }]),
    { id: 'wk_inv', label: '이번 주 투자', expr: 'max(0, wk_start + wk_net - wk_prin - credits)' },
    ...SHOP.derived, ...GAMES.derived, ...SIDE.derived, ...UNLOCK.derived, ...DAYS.derived, ...VISIT.derived, ...CRAFT.derived, ...BIRTH.derived, ...YE.derived, ...PAPER.derived,
    { id: 'works_left', label: '더 올릴 시설', expr: S.vars.filter((v) => /^upg_/.test(v.id)).map((v) => `(${v.id} < ${v.max} ? 1 : 0)`).join(' + ') },
    // 손본 시설 — 현황에 따로 줄이 없는 열한 곳(밭 · 목장 · 가공실 · 배양조는 [공장] 줄에 있다). 산 턴에만 한 줄 가던 것을 늘 알린다(rev 60) — 안 그러면 올린 욕실을 이튿날 낡은 욕실로 그린다
    { id: 'works_say', label: '손본 시설', expr: dots(S.vars.filter((v) => /^upg_/.test(v.id) && !WORKS_SHOWN.includes(v.id)).map((v) => [`${v.id} > 0`, `${Q(`${v.label.replace(/ 단계$/, '')} `)} + ${v.id}`])) },
    ...people.flatMap((p) => {
      const v = (s) => `${p.id}_${s}`;
      const unit = Object.entries(GOODS).reduceRight((rest, [job, g]) => `(${v('did')} == ${Q(job)} ? ${Q(g.unit)} : ${rest})`, '""');
      const grade = (x) => steps([...SKILL.at.keys()].reverse().map((k) => [SKILL.at[k], k]), x), letter = (x) => byLevel(SKILL.names.map(Q), x);
      return [
        // 오늘 맡은 일 — 요일마다 다른 일을 맡길 수 있으니 숙련도와 확률은 담당이 아니라 이것으로 잰다(rev 66). 쉬는 날과 정산날에는 담당
        { id: v('work'), label: `${p.name} 오늘 맡은 일`, expr: `(${JOBS.map((j) => `today_${p.id} == ${Q(j)}`).join(' or ')}) ? today_${p.id} : ${v('job')}` },
        { id: v('fit'), label: `${p.name} 소질 맞음`, expr: MIX.map((m) => `(${v('apt')} == ${Q(m.name)} and ${v('work')} == ${Q(m.job)})`).join(' or ') },
        { id: v('tank'), label: `${p.name} 재조정 중`, expr: `${v('in')} and grow_left > 0 and grow_who == ${Q(p.name)}` },
        // 숙련도 — 품목마다 등급(0~6), 지금 담당의 등급과 글자, 다섯 품목을 한 줄로
        ...Object.entries(GOODS).map(([j, g]) => ({ id: v(`lv_${g.v}`), label: `${p.name} ${j} 등급`, expr: grade(`${v(`sk_${g.v}`)} / xp_x`) })),
        { id: v('lv'), label: `${p.name} 담당 숙련 단계`, expr: byGood(v('work'), (j, g) => v(`lv_${g.v}`), 0) },
        { id: v('skill'), label: `${p.name} 담당 숙련도`, expr: `${v('work')} == "농장" or ${v('work')} == ${Q(PROMO)} ? "—" : ${letter(v('lv'))}` },
        { id: v('ranks'), label: `${p.name} 숙련도`, expr: Object.values(GOODS).map((g) => letter(v(`lv_${g.v}`))).join(' + ') },
        // 포만 — 오늘 끼니를 먹고 난 값이 오늘 양을 정한다
        { id: v('fed'), label: `${p.name} 오늘 포만`, expr: `min(100, ${v('sat')} + meal_today)` },
        { id: v('part'), label: `${p.name} 오늘 만드는 양`, expr: steps(T.full.at, v('fed'), 1, pct), format: '{v}%' },
        // 배정 화면에 보이는 확률 — 정산도 이 값으로 굴린다
        { id: v('bad'), label: `${p.name} 불량 확률`, expr: byHard((h) => steps(h.defect, v('cond'), 1, pct)), format: '{v}%' },
        { id: v('hi'), label: `${p.name} 상급 확률`, expr: `min(100, ${byHard((h) => steps(h.grade, v('mood'), 1, pct))} + ${byLevel(SKILL.hi.map(pct), v('lv'))} + ${byLevel(T.made.map(pct), 'upg_made')} + ${WORK.hi(p)} + ${VOW.hi(p)})`, format: '{v}%' },
        { id: v('mid'), label: `${p.name} 보통 확률`, expr: `min(${byHard((h) => steps(h.grade, v('mood'), 2, pct))}, 100 - ${v('hi')})`, format: '{v}%' },
        { id: v('now'), label: `${p.name} 오늘 일`, expr: `${v('down')} > 0 ? "쓰러져 쉼" : (${v('tank')} ? "탱크에서 재조정" : ${VOYAGE.now(p, DATE.now(p, `(fest ? "축제" : today_${p.id} == "" ? "정산날" : holiday ? "휴일 · " + (trip_go ? trip + " 나들이" : "다 같이 쉼") : (today_${p.id} == "휴식" and trip_go ? "휴식 · " + trip + " 나들이" : ${WORK.now(p, `today_${p.id}`)}))`))})` },
        { id: v('say'), label: `${p.name} 지난 하루`,
          expr: `${v('did')} == ${Q(PROMO)} ? "홍보 — 구독자 +" + ${v('got')} : ${v('did')} + ${VOYAGE.said(p, DATE.said(p, `(${v('did')} == "휴식" and went != "—" ? " · " + went + " 나들이" : "")`))} + (${v('res')} == "불량" ? " 불량(전부 버림)" : (${v('got')} > 0 ? " " + ${v('got')} + ${unit}${` + " " + ${v('res')}`} : ""))` },
      ];
    }),
    ...LIVE.derived, ...BOND.derived, ...DATE.derived, ...VOW.derived, ...FOLK.derived, ...WX.derived, ...STORY.derived, ...WORK.derived, ...PLANET.derived, ...VOYAGE.derived,
  ];

  // ═══ 📅 배정 · ⏩ ═══
  const any = (f) => people.map((p) => `(${p.id}_in and ${f(p)})`).join(' or ');
  const tired = (p) => `${p.id}_cond < 25`, hungry = (p) => `${p.id}_fed < 30`;   // 오늘 끼니를 먹어도 양이 절반인 날
  const whoIs = (f, tail) => people.reduceRight((rest, p) => `(${p.id}_in and ${f(p)} ? ${Q(`${iga(p.name)}${tail}`)} : ${rest})`, '""');
  const NEED = [['feed < feed_need', '오늘 먹을 사료가 모자란다'], [`owed > 0 and power < ${T.tank.cold}`, '공과금이 밀려 전력이 끊기게 생겼다'], ...BIRTH.NEED, ...YE.NEED, SIDE.need, ...FOLK.NEED];   // 까닭은 글이거나 { expr }(이름이 드는 글 — folk.js의 약속)
  // k번째 요일(월 = 1)이 명절인가 — 오늘이거나, 다음으로 오는 날이 이번 주의 명절이다
  const dayOff = (k) => `(dow == ${k} ? holiday : (day_next_kind == "holiday" and not over and day_next_in == ${k} - dow))`, boost = (x) => Object.entries(x.up).map(([j, n]) => `${j} ${signed(n)}`).join(' · ') || `포만 +${x.fill}`;
  S.schedule = {
    label: '이번 주 배정', icon: '📅', settleDay: '일', restWord: '휴식', restDays: REST_DAYS, off: 'holiday or fest',
    // 요일마다 그날 요리가 무엇을 늘리는지, 명절이면 쉬는 날이라고 — 식단을 오가지 않고 배정을 맞춘다(rev 66)
    dayInfo: Object.fromEntries(COOK_DAYS.map((d, i) => {
      const k = i + 1, menu = `menu_${k}`, says = DISHES.reduceRight((rest, [n, x]) => `(${menu} == ${Q(n)} ? ${Q(`${n} · ${boost(x)}`)} : ${rest})`, Q(PLAIN));
      return [d, `{${dayOff(k)} ? (dow == ${k} ? day_icon + " " + day_name : "🎌 " + day_next) + " — 쉬는 날" : (${menu} == ${Q(EMPTY)} ? ${Q(PLAIN)} : (cook_${k} or (dow > 0 and ${k} < dow) ? ${says} : "⚠ " + ${menu} + " — 재료가 모자람"))}`];
    })),
    crew: people.map((p) => ({
      id: p.id, label: p.name, job: `${p.id}_job`, rest: `${p.id}_rest`, week: `${p.id}_week`, when: `${p.id}_in`,
      info: `{${p.id}_tank ? "탱크에서 재조정 중 · " : ""}{not ${UNLOCK.ready} and ${p.id}_work == ${Q(PROMO)} ? "⚠ 방송 세트가 없어 홍보를 못 한다 · " : ""}컨디션 {${p.id}_cond} · 기분 {${p.id}_mood} · 포만 {${p.id}_fed} · {${p.id}_work == ${Q(PROMO)} ? "일하는 날 구독자 +" + ${p.id}_draw : "숙련도 " + ${p.id}_skill + " · 양 " + ${p.id}_part + "% · 불량 " + ${p.id}_bad + "% · 상급 " + ${p.id}_hi + "%"}`,
    })),
    fastForward: {
      label: '빨리 가기', days: ['월', '화', '수', '목', '금'],
      confirm: '이번 주 남은 날을 건너뜁니다 — 다음 입력에 일요일 아침까지 날마다 배정대로 정산해요. 대화가 없는 날은 기분도 친밀도도 안 올라요.',
      stopWhen: [...NEED.map((x) => x[0]), any(tired), any(hungry)].join(' or '),
      // 급한 것 하나만 — 차례는 stopWhen과 같다
      stopLabel: `{${NEED.reduceRight((rest, [c, say]) => `(${c} ? ${typeof say === 'string' ? Q(say) : say.expr} : ${rest})`, `(${any(tired)} ? ${whoIs(tired, ' 지쳤다')} : ${whoIs(hungry, ' 굶주렸다')})`)}}`,
      report: ['credits', ...Object.values(GOODS).map((g) => g.v), 'feed', ...people.flatMap((p) => [`${p.id}_cond`, `${p.id}_mood`])],
    },
  };

  // ═══ 🌙 하루 마감 ═══
  const SAT = 'weekday == "토"';
  const COLD = T.tank.cold;   // 전력이 이 아래면 사람도 춥고 탱크도 식는다
  // 앞 반 — 한 일을 정하고 굴려서 창고에 넣는다. 용량은 앞사람이 넣은 뒤의 재고로 재서 둘이 같은 품목이어도 안 넘친다
  const produce = (p) => {
    const v = (s) => `${p.id}_${s}`, did = v('did'), res = v('res'), got = v('got');
    const isGood = Object.keys(GOODS).map((j) => `${did} == ${Q(j)}`).join(' or ');
    // 양 — (기준 × 난이도 + 정제실 + 요리) × 포만도 몫, 백분의 하나로 센다. 끼니를 먹고 난 포만도로 재고, 별미에 안 들어가 줄어도 0 아래로는 안 간다
    // 기준이 그대로인 난이도는 반올림, 줄어든 난이도는 못 채운 몫(frac)을 다음 날로 넘긴다 — 하루 네 병인 술도 똑같이 깎이게 (모의실험과 같다)
    const cut = onlyIf((h) => h.q !== 1), madeOf = (job) => `(${byHard((h) => Math.round(T.goods[job].q * h.q * 100) / 100)} + ${byDish('ate', (d) => d.up[job] || 0)} + ${byLevel(T.goods[job].refine, 'upg_refine')})`;
    const byDid = (f) => Object.entries(GOODS).reduceRight((rest, [j, g]) => `(${did} == ${Q(j)} ? ${f(j, g)} : ${rest})`, '0'), works = `(${res} != "—" and ${res} != "불량")`;
    return [
      { set: did, expr: `not ${v('in')} ? "—" : (${v('down')} > 0 ? "쓰러짐" : (${v('tank')} and today_${p.id} != "" ? ${Q(TUNE)} : (${gone(p)} ? ${Q(TRIP)} : (fest ? ${Q(FEST)} : (today_${p.id} == "" ? "정산날" : (holiday ? ${Q(HOLI)} : today_${p.id}))))))` },
      { set: v('r1'), expr: 'rand(1, 100)' },
      { set: v('r2'), expr: 'rand(1, 100)' },
      { set: v('r3'), expr: 'rand(1, 100)' },
      { set: res, expr: `(${isGood}) ? (${v('r1')} <= ${v('bad')} ? "불량" : (${v('r2')} <= ${v('hi')} ? (${v('lv')} == ${SKILL_LAST} and ${v('r3')} <= ${SKILL.best} ? "특급" : "상급") : (${v('r2')} <= ${v('hi')} + ${v('mid')} ? "보통" : "하급"))) : "—"` },
      { set: 'fame', expr: `fame + (${res} == "상급" or ${res} == "특급" or (${did} == ${Q(PROMO)} and ${v('mood')} >= ${T.cast.fine}) ? ${byHard((h) => (h.fame === 1 ? T.fame.fine : `(${v('r3')} <= ${pct(h.fame)} ? ${T.fame.fine} : 0)`))} : 0)` },
      { set: 'batch', expr: `${works} ? max(0, round(${byDid(madeOf)} * ${steps(T.full.at, v('sat'), 1, pct)}) + (${cut} ? ${v('frac')} : 50)) : 0` },
      { set: got, expr: `${works} ? max(0, min(floor(batch / 100), ${byDid((j, g) => `${g.v}_cap - ${g.v}`)})) : 0` },
      { set: v('frac'), expr: `(${cut}) ? (${works} ? batch % 100 : ${v('frac')}) : 0` },
      ...Object.entries(GOODS).flatMap(([j, g]) => {
        const [hi, mid, lo] = T.goods[j].price;
        return [
          { set: g.v, expr: `${g.v} + (${did} == ${Q(j)} ? ${got} : 0)` },
          { set: g.val, expr: `${g.val} + (${did} == ${Q(j)} ? ${got} * (${res} == "특급" ? ${T.goods[j].best} : (${res} == "상급" ? ${hi} : (${res} == "보통" ? ${mid} : ${lo}))) : 0)` },
          // 숙련도 — 불량이 안 난 날만. 굴림과 값을 다 정한 뒤에 쌓는다
          { set: v(`sk_${g.v}`), expr: `(${did} == ${Q(j)} and ${res} != "불량") ? min(${v(`sk_${g.v}`)} + (${v('fit')} ? ${SKILL.quick} : ${SKILL.step}), ${SKILL_TOP} * xp_x) : ${v(`sk_${g.v}`)}` },
        ];
      }),
      { set: 'feed', expr: `feed + (${did} == "농장" ? ${T.farm.feed} + (weather == "맑음" ? ${SKY.sunFeed} : 0) + ${WORK.feed(p)} : 0)` },
      // 농장 담당 — 구획 셋을 돌며 심은 것을 하나씩, 계란 하나, 목장을 지었으면 고기도
      ...Object.values(CROPS).map((id) => ({ set: id, expr: `min(${id} + (${did} == "농장" ? ${id}_walk * ${T.farm.food} : 0), ${T.field.max})` })),
      { set: 'egg', expr: `min(egg + (${did} == "농장" ? ${T.farm.egg} : 0), ${T.field.max})` },
      { set: 'meat', expr: `min(meat + (${did} == "농장" and upg_ranch > 0 ? ${T.farm.meat} : 0), ${T.field.max})` },
    ];
  };
  // 끼니 — 하루를 시작할 때 정해 둔 오늘 요리를 먹고 재료를 쓴다. 요리가 없으면 사료. ate와 meal이 그날 밤 보너스와 포만을 정한다
  const COOK = [
    { set: 'meal', expr: 'meal_today' }, { set: 'ate', expr: 'dish_today' },
    ...Object.entries(LARDER).map(([g, id]) => ({ set: id, expr: `${id} - ${byDish('ate', (d) => d.need[g] || 0)} * joined` })),
    { set: 'feed', expr: `max(feed - (ate == ${Q(PLAIN)} ? joined : 0) - (grow_new ? 1 : 0), 0)` },
    ...people.map((p) => ({ set: `${p.id}_sat`, expr: `${p.id}_in ? min(100, ${p.id}_sat + meal) : ${p.id}_sat` })),
  ];
  // 토요일 밤 — 구획마다 거두고 목장에서 계란과 고기가 나온다. 일요일에 다음 주 식단을 짤 재료다
  const HARVEST = [
    ...Object.values(CROPS).map((id) => ({ set: id, expr: `weekday == "토" ? min(${id} + ${id}_got * (fest and day_id == "seed" ? 2 : 1) + ${VISIT.bee(id)}, ${T.field.max}) : ${id}` })),
    ...['egg', 'meat'].map((id) => ({ set: id, expr: `weekday == "토" ? min(${id} + ranch_${id}, ${T.field.max}) : ${id}` })),
  ];
  // 뒤 반 — 먹고, 지치고, 마음이 움직인다. 없는 사람은 그대로 둔다
  const settle = (p) => {
    const v = (s) => `${p.id}_${s}`, did = v('did');
    const by = (table, other) => Object.entries(table).reduceRight((rest, [j, n]) => `(${did} == ${Q(j)} ? ${n} : ${rest})`, String(other));
    const tire = Object.fromEntries([...Object.keys(GOODS).map((j) => [j, byHard((h) => -Math.round(T.goods[j].tired * h.tired))]),
      ['농장', T.farm.body], [PROMO, byHard((h) => -Math.round(T.cast.tired * h.tired))], ['휴식', T.body.rest], [TUNE, T.body.rest], ['쓰러짐', T.body.faintRest], ['정산날', T.body.sunday], [FEST, T.year.fest.cond], [HOLI, T.year.holiday.cond], [TRIP, T.year.fest.cond]]);
    const bath = byLevel(T.bath, 'upg_bath');   // 일한 날 밤에 씻는다
    const heart = Object.fromEntries([...Object.keys(GOODS).map((j) => [j, `(${T.heart.work} + ${bath})`]), ['농장', `(${T.farm.heart} + ${bath})`], [PROMO, `(${T.heart.work} + ${bath})`], [TUNE, T.heart.rest], ['휴식', `(${T.heart.rest} + trip_mood)`], [HOLI, `(${T.year.holiday.mood} + trip_mood)`], [FEST, T.year.fest.mood], [TRIP, 'vy_mood']]);
    const here = (expr, self) => `${v('in')} ? ${expr} : ${self}`;
    const burn = Object.fromEntries([...Object.keys(GOODS).map((j) => [j, byHard((h) => Math.round(T.goods[j].food * h.food))]), ['농장', T.full.farm], [PROMO, byHard((h) => Math.round(T.cast.food * h.food))]]), starved = `${v('sat')} <= 0`;   // 하루 쓰는 포만 — 나머지 날은 T.full.rest
    return [
      { set: v('sat'), expr: here(`max(0, ${v('sat')} - ${by(burn, T.full.rest)})`, v('sat')) },
      { set: v('cond'), expr: here(`clamp(${v('cond')} + ${by(tire, 0)} + ${byLevel(T.bed, 'upg_quarters')} + (${did} == "농장" ? sky_farm : ((${JOBS.map((j) => `${did} == ${Q(j)}`).join(' or ')}) ? sky_work : (${did} == ${Q(TRIP)} ? 0 : sky_rest))) + (power < ${COLD} ? -10 : 0) + (${starved} ? ${T.full.hungry.cond} : 0), 0, 100)`, v('cond')) },
      // 기분 — 오늘 돌봄과 요리를 더하고, 보통으로 조금 돌아간 뒤, 한 일이 더해진다 (모의실험과 같은 차례)
      { set: v('mood'), expr: here(`clamp(${v('mood')} + ${v('care')} + (${v('care')} > 0 ? ${byLevel(T.lounge, 'upg_lounge')} : 0) + ${byDish('ate', (d) => d.mood + (d.need[p.likes] ? T.likes : 0))}, 0, 100)`, v('mood')) },
      { set: v('mood'), expr: here(`clamp(${v('mood')} + ${steps(T.calm, v('mood'))} + ${by(heart, 0)} + (${v('res')} == "불량" ? ${T.heart.defect} : 0) + wx_mood + ${DATE.heart(p, `${did} == "휴식" or ${did} == ${Q(HOLI)}`)} + (${starved} ? ${T.full.hungry.mood} : 0) + (${v('down')} == 0 and ${v('cond')} <= 0 ? ${T.heart.faint} : 0), 0, 100)`, v('mood')) },
      { set: v('down'), expr: here(`(${v('down')} > 0 ? ${v('down')} - 1 : (${v('cond')} <= 0 ? ${T.body.faintDays} : 0))`, '0') },
      { set: v('care'), expr: '0' },
    ];
  };
  // 시세와 주문 — 토요일 밤에 굴려 일요일 아침에 예고하고, 일요일 밤에 바뀐다. 첫 달과 첫 주문은 첫 응답 뒤에(rules.events의 first_news)
  // 2월은 28일로 본다 — 윤년 2월 29일이 일요일인 해에만 시세가 한 번 더 바뀐다
  const DIM = '(month == 2 ? 28 : ((month == 4 or month == 6 or month == 9 or month == 11) ? 30 : 31))';
  const LAST_SUN_TOMORROW = `weekday == "토" and dom < ${DIM} and dom + 8 > ${DIM}`;   // 내일이 이달 마지막 일요일
  const ORDER_TOMORROW = 'weekday == "토" and order_weeks <= 1';                            // 내일이 주문 기한
  const MARKET_BY_ROLL = byHard((h, n) => byRoll(MARKETS_BY[n].map((m) => m.text), 'news_roll')), GOOD_NAMES = Object.keys(GOODS);
  const orderQty = (x) => byGood(x, (j) => T.goods[j].order, 0);
  const NEWS = [
    // 바꾸기를 먼저 — 예고 칸을 비우고 나서 굴려도 토요일과 일요일은 겹치지 않는다
    { set: 'market', expr: `(${SUN} and market_next != "—") ? market_next : market` },
    { set: 'market_next', expr: `${SUN} ? "—" : market_next` },
    { set: 'order_good', expr: `(${SUN} and order_next != ${Q(NONE)}) ? order_next : order_good` },
    { set: 'order_left', expr: `(${SUN} and order_next != ${Q(NONE)}) ? ${orderQty('order_next')} : order_left` },
    { set: 'order_span', expr: `(${SUN} and order_next != ${Q(NONE)}) ? order_next_w : order_span` }, { set: 'order_feast', expr: `(${SUN} and order_next != ${Q(NONE)}) ? feast_next : order_feast` },
    { set: 'order_weeks', expr: `${SUN} ? (order_next != ${Q(NONE)} ? order_span : max(order_weeks - 1, 0)) : order_weeks` },
    { set: 'order_next', expr: `${SUN} ? ${Q(NONE)} : order_next` }, { set: 'feast_next', expr: `${SUN} ? "" : feast_next` },
    { set: 'news_roll', expr: MARKET_ROLL },
    { set: 'market_next', expr: `(${LAST_SUN_TOMORROW} and not (${WEEKLY})) ? ${MARKET_BY_ROLL} : market_next` },
    { set: 'market', expr: `(${SAT} and (${WEEKLY})) ? ${MARKET_BY_ROLL} : market` },   // 지옥 — 예고 없이 일요일 아침에 바뀌어 있다
    { set: 'news_roll', expr: `rand(1, ${GOOD_NAMES.length})` },
    { set: 'feast_next', expr: `(${ORDER_TOMORROW} and ${DAYS.feast.due}) ? lead_next_id : feast_next` },   // 대목 — 축제 앞 일요일이 마감인 주문은 그 축제의 품목으로
    { set: 'order_next', expr: `(${ORDER_TOMORROW}) ? ${DAYS.feast.good(byRoll(GOOD_NAMES, 'news_roll'))} : order_next` },
  ];
  const HAPPEN = buildEvents({ town: VISIT, people, iga, goods: GOODS, openAt: (name) => TOWN.openWhen(TOWN.LIST.find((p) => p.name === name)) });
  // 🏅 업적 — feats.js
  const FEATS = buildFeats({ planet: PLANET.feats, voyage: VOYAGE.feats, people, goods: Object.values(GOODS), zones: ZONES, trips: TRIPS, skillTop: SKILL_LAST, upg: S.vars.filter((v) => /^upg_/.test(v.id)).map((v) => ({ id: v.id, max: v.max })) });
  const SLEEP = {
    id: 'sleep', label: '🌙 하루 마감', mode: 'oneshot', dayClose: true,
    detours: [...BIRTH.detours, ...YE.detours, ...VOYAGE.detours, ...DATE.detours],   // 생일 파티 → 송년회 → 여행지의 밤 → 밤에 누가 방문을 두드린다. 위에서부터 맞는 첫 줄만 온다
    inject: '[하루 마감] 하루를 마치고 잠들었다 — 하루치 생산·소비는 시스템이 정산했다(현황의 "지난 하루"). 이튿날 아침 장면으로 이어 쓴다.',
    effects: [
      ...UNLOCK.NIGHT,   // 맨 앞 — 오늘 밤에 열리는 앱은 내일 하루 🆕다
      ...COOK,
      ...people.flatMap(produce),
      ...HARVEST, ...CRAFT.NIGHT, ...PAPER.NIGHT,
      // 마을 수익 — 토요일 밤에 들어온다. 일요일 아침 장터에서 이자로 쓸 수 있게
      ...['credits', 'wk_etc'].map((id) => ({ set: id, expr: `${id} + (weekday == "토" ? town_income * (fest and day_id == "found" ? 2 : 1) : 0)` })),
      { set: 'went', expr: `(${people.map((p) => `(date_day != ${Q(p.name)} and (${p.id}_did == "휴식" or ${p.id}_did == ${Q(HOLI)}))`).join(' or ')}) and trip_go ? trip : "—"` },
      // 공과금 — 밀린 고지서가 있으면 밤마다 전력이 떨어지고, 없으면 돌아온다. 오늘 쓴 것을 쌓고 토요일 밤에 고지서로 바꾼다
      { set: 'power', expr: `owed > 0 ? max(0, power - ${T.bill.cut}) : min(100, power + ${T.bill.back})` },
      ...BILLS.map(([id]) => ({ set: `acc_${id}`, expr: `acc_${id} + day_${id}` })),
      { set: 'owed', expr: 'owed + (weekday == "토" ? bill_acc : 0)' },
      ...BILLS.flatMap(([id]) => [{ set: `due_${id}`, expr: `weekday == "토" ? acc_${id} : due_${id}` }, { set: `acc_${id}`, expr: `weekday == "토" ? 0 : acc_${id}` }]),
      ...FOLK.DUSK, ...LIVE.DUSK, ...YEAR.DUSK, ...people.flatMap(settle), ...YEAR.NIGHT, ...FEATS.night, ...DAYS.NIGHT, ...BIRTH.NIGHT, ...YE.NIGHT, ...VOW.NIGHT,
      ...HAPPEN.NIGHT, ...VISIT.NIGHT, ...DATE.NIGHT, ...FOLK.NIGHT, ...WORK.NIGHT, ...VOYAGE.NIGHT,
      ...TRIPS.map((p) => ({ set: p.been, expr: `${p.been} or went == ${Q(p.name)}` })),   // 다 같이 '처음'을 누린 뒤에 적는다
      { set: 'feed', expr: `max(feed - (${SUN} ? mouths : 0), 0)` },
      // 배양조 — 밤마다 하나씩, 탱크가 식은 밤은 안 센다. 다 되면 소질이 붙고, 새 사람이면 합류한다
      { set: 'grow_left', expr: 'grow_left > 0 and not tank_cold ? grow_left - 1 : grow_left' },
      ...people.map((p) => ({ set: `${p.id}_apt`, expr: `(grow_who == ${Q(p.name)} and grow_left == 0 and grow_mix != "—") ? grow_mix : ${p.id}_apt` })),
      ...cands.map((p) => ({ set: `${p.id}_in`, expr: `${p.id}_in or (grow_who == ${Q(p.name)} and grow_left == 0)` })),
      { set: 'grow_mix', expr: 'grow_left == 0 ? "—" : grow_mix' }, { set: 'grow_who', expr: 'grow_left == 0 ? "없음" : grow_who' },
      // 내일 날씨 → 이튿날 07:00 (잠은 skip_min — skip_day + 1은 시각을 보존해 아침이 안 된다)
      // 덮어쓴다 — 대리 정산(day_passed)은 보조가 같은 턴에 적은 분 뒤에 돌아서, 더하면 그 분만큼 07:00을 지나친다
      ...WX.NIGHT,
      { set: 'skip_min', expr: '((1859 - hour * 60 - minute) % 1440) + 1' },
      ...PLANET.NIGHT,   // 정산서를 넘기기 전에 — 판촉비와 보너스가 이번 주 줄에 적힌다
      // 일요일 밤 주간 마감 — 이자를 안 냈으면 밀린 이자로 남고, 벌써 밀려 있었으면 소지금에서 거둬 간다(collect.js)
      ...DUN.NIGHT,
      { set: 'interest_paid', expr: `${SUN} ? false : interest_paid` }, { set: 'free_weeks', expr: `${SUN} ? max(free_weeks - 1, 0) : free_weeks` },
      // 정산서 넘기기 — 투자는 남은 돈에서 거꾸로 세니 먼저
      { set: 'net_best', expr: `${SUN} ? max(net_best, wk_net) : net_best` }, { set: 'lw_inv', expr: `${SUN} ? wk_inv : lw_inv` }, ...BOOK.map(([id]) => ({ set: `lw_${id}`, expr: `${SUN} ? wk_${id} : lw_${id}` })), ...BOOK.map(([id]) => ({ set: `wk_${id}`, expr: `${SUN} ? 0 : wk_${id}` })), { set: 'wk_start', expr: `${SUN} ? credits : wk_start` },
      ...SHOP.NIGHT,
      { set: 'relief_calm', expr: `${SUN} ? max(relief_calm - 1, 0) : relief_calm` }, { set: 'relief_n', expr: 'relief_calm == 0 ? 0 : relief_n' },
      ...NEWS,
      ...LIVE.night, ...PAPER.PAY,
      // 잠은 숙소에서 — 안 옮기면 이튿날 아침 장면이 어제 있던 곳의 배경으로 시작한다
      { set: 'location', expr: '"숙소"' },
    ],
  };

  // ═══ 🚚 장터 · 🧬 배양 ═══ 일요일만. 사는 곳은 🛒 통신판매(shop.js). 태블릿에서 누르는 즉시 처리한다(instant, v1.31.0) —
  // 돈이 모자란 단추는 잠겨 있고, 한 일은 다음 입력에 [한 일] 한 줄로 모델에게 간다. 화면의 줄 순서 = 배열 순서(납품 → 출하 → 이자와 공과금 → 대출 → 원금).
  const BONUS = `(deal_n > 0 and deal_n >= order_left ? order_bonus : 0)`;
  // 명성은 돈 다음에 — 이번 주문의 보너스는 채울 때의 등급으로 받는다
  const PRAISE = { set: 'fame', expr: `fame + (deal_n > 0 and deal_n >= order_left ? ${byHard((h) => Math.round(T.fame.order * h.fame))} : 0)` };
  const sellAll = (job, icon, obj) => {
    const g = GOODS[job];
    return {
      id: `sell_${g.v}`, label: `${icon} ${job} 출하`, mode: 'oneshot', instant: true, when: `${SUN} and ${g.v} > 0`,
      inject: `[장터] ${obj} 전부 출하했다 — 값은 등급과 {price_when} 시세대로 장부에 들어왔다.`,
      // 주문받은 품목이면 주문 몫부터 채운다 — 모르고 다 팔아서 주문을 놓치지 않게
      effects: [
        { set: 'deal_n', expr: `order_good == ${Q(job)} ? min(order_left, ${g.v}) : 0` },
        ...promoPlus(`${g.v}_worth + deal_n * order_floor`), { set: 'wk_sell', expr: `wk_sell + ${g.v}_worth + deal_n * order_floor` }, { set: 'wk_order', expr: `wk_order + ${BONUS}` }, ...upSale(`${g.v}_adj`, `${g.v}_worth`), planetSold(g.v, `${g.v}_worth`),
        { set: 'credits', expr: `credits + ${g.v}_worth + deal_n * order_floor + promo_n + ${BONUS}` }, PRAISE,
        { set: 'order_left', expr: 'order_left - deal_n' },
        { set: g.v, expr: '0' }, { set: g.val, expr: '0' },
      ],
    };
  };
  // 납품만 따로 — 아무 요일이나. 나머지 재고는 그대로 두고 주문 몫만 이달 시세로 넘긴다. 되는 만큼 나눠 내도 된다
  const DELIVER = {
    id: 'deliver', label: '🚚 주문 납품', mode: 'oneshot', instant: true, when: 'order_left > 0 and order_stock > 0',
    inject: '[납품] 주문받은 품목을 실어 보냈다 — 값은 장부에 들어왔다. 주문이 얼마나 찼는지는 현황의 납품 주문대로.',
    effects: [
      { set: 'deal_n', expr: 'min(order_left, order_stock)' },
      { set: 'deal_val', expr: byGood('order_good', (j, g) => `round((${g.val} > 0 ? ${g.val} : ${g.v} * ${T.goods[j].price[1]}) * deal_n / max(${g.v}, 1))`, 0) },
      ...promoPlus(`deal_val + deal_n * (${byGood('order_good', (j, g) => `${g.v}_adj`, 0)} + order_floor)`), { set: 'wk_sell', expr: `wk_sell + deal_val + deal_n * (${byGood('order_good', (j, g) => `${g.v}_adj`, 0)} + order_floor)` }, { set: 'wk_order', expr: `wk_order + ${BONUS}` },
      { set: 'credits', expr: `credits + deal_val + deal_n * (${byGood('order_good', (j, g) => `${g.v}_adj`, 0)} + order_floor) + promo_n + ${BONUS}` }, PRAISE,
      ...upSale(byGood('order_good', (j, g) => `${g.v}_adj`, 0), `deal_val + deal_n * ${byGood('order_good', (j, g) => `${g.v}_adj`, 0)}`),
      ...Object.entries(GOODS).map(([j, g]) => planetSold(g.v, `(order_good == ${Q(j)} ? max(0, deal_val + deal_n * ${g.v}_adj) : 0)`)),
      ...Object.entries(GOODS).flatMap(([j, g]) => [
        { set: g.val, expr: `max(0, ${g.val} - (order_good == ${Q(j)} ? deal_val : 0))` },
        { set: g.v, expr: `${g.v} - (order_good == ${Q(j)} ? deal_n : 0)` },
      ]),
      { set: 'order_left', expr: 'order_left - deal_n' },
    ],
  };
  // 원금 — 조금씩 · 크게 · 낼 것(이자 · 공과금 · 모자란 사료)만 남기고 전부. 빚이 1억쯤이라 500씩만으로는 200번을 눌러야 한다
  const PAY = [['pay_principal', 500, '500'], ['pay_big', 5000, '5,000'], ['pay_all', 0, '남는 돈 전부']];
  const SHOP_ACTIONS = [
    ...[['우유', '우유를'], ['꿀', '꿀을'], ['술', '술을'], ['식수', '식수를'], ['연료', '연료를']].map(([j, obj]) => sellAll(j, GOOD_ICON[j], obj)),
    {
      // 이자와 공과금을 한 단추로. 돈이 모자라면 공과금만이라도 따로 낼 수 있다(밀린 고지서는 아무 날이나)
      id: 'pay_interest', label: '💰 이자 · 공과금 내기', mode: 'oneshot', instant: true, when: `${SUN} and dues > 0 and credits >= dues`,
      inject: `[장터] 이번 주 ${rentSay('이자와 ')}공과금을 냈다 — 영수증이 장부에 붙었다.{arrear_paid > 0 ? " 밀린 이자 " + arrear_paid + "cr도 같이 냈다. 독촉장은 이제 휴지다." : ""}`,
      effects: [{ set: 'credits', expr: 'credits - dues' }, ...DUN.settle, { set: 'wk_bill', expr: 'wk_bill + owed' }, { set: 'interest_paid', expr: 'true' }, { set: 'owed', expr: '0' }],
    },
    DUN.action,
    {
      id: 'pay_bill', label: '🧾 공과금만 내기', mode: 'oneshot', instant: true, when: 'owed > 0 and credits >= owed',
      inject: '[공과금] 고지서를 냈다 — 전력이 차츰 돌아온다.',
      effects: [{ set: 'credits', expr: 'credits - owed' }, { set: 'wk_bill', expr: 'wk_bill + owed' }, { set: 'owed', expr: '0' }],
    },
    {
      // 막다른 길을 없앤다 — 굶으면 쓰러지고, 쓰러지면 못 벌어 돌아올 길이 없었다. 현금은 안 준다(빌려서 투자하지 않게)
      id: 'relief', label: '🆘 구제 대출', mode: 'oneshot', instant: true, when: 'relief_ok',
      inject: '[구제 대출] 살림이 바닥나 섹터 7 협동조합이 한 주 치 사료를 외상으로 실어다 주고 공과금을 대신 내 줬다 — 값은 웃돈을 얹어 나중에 갚기로 했다.',
      effects: [{ set: 'relief_owed', expr: 'relief_owed + relief_cost' }, { set: 'feed', expr: 'feed + lack_feed' }, { set: 'owed', expr: '0' },
        { set: 'relief_n', expr: `min(relief_n + 1, ${T.relief.rates.length - 1})` }, { set: 'relief_calm', expr: String(T.relief.calm) }, { set: 'relief_used', expr: 'relief_used + 1' }],   // 값 먼저 — 살림이 차면 값이 0이 된다
    },
    {
      id: 'pay_relief', label: '🤝 구제 대출 갚기', mode: 'oneshot', instant: true, when: `${SUN} and relief_owed > 0 and credits >= relief_owed`,
      inject: '[구제 대출] 협동조합에 진 외상을 다 갚았다.',
      effects: [{ set: 'credits', expr: 'credits - relief_owed' }, { set: 'wk_feed', expr: 'wk_feed + relief_owed' }, { set: 'relief_owed', expr: '0' }],
    },
    ...PAY.map(([id, much, label]) => ({
      id, label: `💳 원금 ${label} 상환`, mode: 'oneshot', instant: true, when: `${SUN} and not ${NO_RENT} and debt > 0 and ${much ? `credits >= min(${much}, debt)` : 'spare_cash > 0'}`,   // 이자가 없는 4월에는 갚아도 덜 나가는 돈이 없다 — 첫날에 눌러 시작 자금만 날리지 않게 (유저 2026-12-24)
      inject: `[장터] 원금 {paid_now}cr을 갚았다 — {debt <= 0 ? "이제 빚이 없다" : (rent_full == 0 ? "남은 빚이 그만큼 줄었다" : "다음 주 이자가 조금 준다")}.`,
      effects: [{ set: 'paid_now', expr: `min(${much || 'spare_cash'}, debt)` }, { set: 'credits', expr: 'credits - paid_now' }, { set: 'wk_prin', expr: 'wk_prin + paid_now' }, { set: 'debt', expr: 'debt - paid_now' }],   // 빚이 더 적으면 남은 만큼만
    })),
  ];
  // 🧬 배양조 — 고른 사람과 배합을 넣는다. 배양은 돈과 재료, 재조정은 재료만(구제 대출 중에도 된다)
  const pour = (nights, more = []) => [
    ...MIX.map((m) => ({ set: LARDER[m.crop], expr: `${LARDER[m.crop]} - (mix_pick == ${Q(m.name)} ? mix_need : 0)` })),
    ...more, { set: 'grow_mix', expr: 'mix_pick' }, { set: 'grow_left', expr: nights }, { set: 'grow_who', expr: 'tank_pick' },
  ];
  const ready = (p) => `${SUN} and grow_left == 0 and tank_pick == ${Q(p.name)} and mix_ok`;
  const TANK_ACTIONS = [
    ...cands.map((p) => ({
      id: `grow_${p.id}`, label: `🧬 ${p.name} 배양`, mode: 'oneshot', instant: true, when: `${ready(p)} and not ${p.id}_in and relief_owed == 0 and credits >= grow_cost`,
      inject: `[배양조] ${p.name}의 배양을 시작했다 — 두 주를 꼬박 키우면 깨어난다. 아직은 탱크 속에서 잠들어 있다.`,
      effects: pour(String(T.tank.grow), [{ set: 'credits', expr: 'credits - grow_cost' }]),
    })),
    ...people.map((p) => ({
      id: `tune_${p.id}`, label: `🧬 ${p.name} 재조정`, mode: 'oneshot', instant: true, when: `${ready(p)} and ${p.id}_in and ${p.id}_down == 0`,
      inject: `[배양조] ${iga(p.name)} 재조정을 받으러 탱크에 들어갔다 — 며칠 동안 미지근한 배양액 속에서 쉬며 몸을 다시 맞춘다. 그동안 일은 하지 않는다.`,
      effects: pour(byLevel(T.tank.tune, 'upg_tank')),
    })),
  ];
  S.actions = [...START.actions, DELIVER, ...SIDE.actions, ...SHOP_ACTIONS, ...CRAFT.actions, ...SHOP.actions, ...DAYS.actions, ...WX.actions, ...TANK_ACTIONS, ...LIVE.actions, WORK.action, ...DATE.actions, ...VOYAGE.actions, ...VOW.actions, ...PAPER.actions, SLEEP];
  S.scenario = STORY.scenario;
  S.bonds = BOND.bonds; S.gazette = PAPER.gazette; S.arcade = GAMES.arcade;   // 🕹️ 놀이판(rev 67) — games.js
  S.stream = LIVE.stream; S.achievements = FEATS.achievements;
  S.papers = buildPapers({ people, goods: GOODS, book: BOOK, incomes: IN, outgoes: OUT, buyers: BUYERS, icons: GOOD_ICON, none: NONE, more: [UNLOCK.paper, CRAFT.paper, ...BIRTH.papers, YE.paper, FOLK.paper, ...DUN.papers, DATE.paper, ...VOYAGE.papers, VOW.paper, PLANET.paper, ...DAYS.papers] });   // 🧾 결과 종이 — papers.js

  // ═══ 🏭 공장 패널 ═══ 자리표시자는 식 값 그대로 들어간다(변수 format 안 탐) — 단위를 여기 쓴다
  // 💡 화면은 엔진의 전광판 조각으로 짠다 (v1.36.0, core/tablet.js): sct-bds > sct-bd(판) · sct-tr(표) · sct-stat(이름 + 숫자) · sct-gauge(눈금).
  // 규칙 하나 — 제목 · 이름 · 숫자 · 아이콘은 도트(sct-led), 긴 설명은 보통 글자
  const stat = (name, value, cls = 'sct-c-ice', size = '') => `<div class="sct-stat"><small>${name}</small>${led(value, `${size ? size + ' ' : ''}${cls}`)}</div>`;
  const row = (cols, cells, cls = '') => `<div class="sct-tr${cls ? ' ' + cls : ''}"${cols ? ` style="--c:${cols}"` : ''}>${cells.join('')}</div>`;
  const gauge = (part, all) => `<div class="sct-gauge"><i style="width:{round(100 * min(1, (${part}) / max(1, ${all})))}%"></i></div>`;
  const enough = (have, need) => `{${have} < ${need} ? "sct-c-bad" : "sct-c-ok"}`;
  // 📒 정산서 — 수입 − 지불 = 순수익. 장터 안의 탭. 이번 주 줄은 팔고 낼 때마다 바뀐다
  const BOOK_COLS = 'minmax(0,1.6fr) minmax(0,1fr) minmax(0,1fr)', plus = (v) => `{${v} > 0 ? "+" + ${v} : (${v} < 0 ? "−" + abs(${v}) : "0")}`, minus = (v) => `{${v} > 0 ? "−" + ${v} : "0"}`;
  const bookRow = (label, id, show, tone, strong) => row(BOOK_COLS, [strong ? led(label, 'sct-led-s') : `<span>${label}</span>`, ...['wk', 'lw'].map((w) => led(show(`${w}_${id}`), `${strong ? '' : 'sct-led-s '}${tone(`${w}_${id}`)}`))]);
  const LEDGER = board('📒 정산서', row(BOOK_COLS, ['<span>수입 − 지불 = 순수익</span>', '<span>이번 주</span>', '<span>지난주</span>'], 'sct-th')
    + BOOK.filter(([id]) => IN.includes(id)).map(([id, label]) => bookRow(`수입 · ${label}`, id, plus, (v) => `{${v} > 0 ? "sct-c-ok" : (${v} < 0 ? "sct-c-bad" : "sct-c-dim")}`)).join('')
    + BOOK.filter(([id]) => OUT.includes(id)).map(([id, label]) => bookRow(`지불 · ${label}`, id, minus, (v) => `{${v} > 0 ? "sct-c-bad" : "sct-c-dim"}`)).join('')
    + bookRow('순수익', 'net', plus, (v) => `{${v} >= 0 ? "sct-c-warn" : "sct-c-bad"}`, true)
    + bookRow('순수익 밖 · 투자', 'inv', minus, () => 'sct-c-dim') + bookRow('순수익 밖 · 원금', 'prin', minus, () => 'sct-c-dim'));
  const STORE_COLS = 'minmax(0,1.2fr) minmax(0,1.1fr) minmax(0,2fr) minmax(0,1.1fr)';
  const STORE_TPL = boards(
    board('', row(STORE_COLS, ['<span>📦 창고</span>', '<span>재고</span>', '<span>찬 만큼</span>', '<span>팔면</span>'], 'sct-th')
      + Object.entries(GOODS).map(([j, g]) => row(STORE_COLS, [led(`${GOOD_ICON[j]} ${j}`), led(`{${g.v}}/{${g.v}_cap}${g.unit}`, 'sct-c-ice'), gauge(g.v, `${g.v}_cap`), led(`{${g.v}_worth}cr`, 'sct-c-warn')])).join('')
      + '<p>용량을 넘긴 품목은 버려진다{cast_up > 0 ? ". 팔 때는 방송 덤 " + cast_up + "%가 따로 붙는다" : ""}{craft_say != "" ? ". 🧀 가공품 — " + craft_say + ", " + craft_val + "cr" : ""}</p>'),
    cols(
      board('🥕 재료', `<div class="sct-stats">${Object.entries(LARDER).map(([n, v]) => stat(n, `{${v}}`)).join('')}</div>`),
      board('🔋 살림', `<div class="sct-stats">${stat('사료 · 오늘 {feed_need}', '{feed}포대', enough('feed', 'feed_need'))}${stat('이번 주 공과금', '{bill_acc}cr', 'sct-c-warn')}${stat('전력', '{power}%', `{power < ${T.tank.cold} ? "sct-c-bad" : "sct-c-ok"}`)}</div><p>수도 {acc_water} · 전기 {acc_power} · 연료비 {acc_heat}cr — 토요일 밤에 고지서가 나온다{spark_on ? " · 이번 주는 전기비가 없다" : ""}{mouths > 0 ? " · " + mouths_who + " 일요일마다 사료 " + mouths + "포대" : ""}</p><p>{cat ? "🐈 창고 고양이 — " + (cat_name == "" ? "아직 이름이 없다. 이야기에서 지어 주면 여기 적힌다" : cat_name) + ". 쥐가 안 든다" : ""}</p>`)),
    board('📒 장부 — {week}주차', `<div class="sct-stats">${stat('소지금', '{credits}cr', '{credits < 0 ? "sct-c-bad" : "sct-c-warn"}')}${stat('빚', '{debt_say}cr', '{debt > 0 ? "sct-c-bad" : "sct-c-ok"}')}${stat('이번 주 이자', '{interest}cr', '{interest > 0 and not interest_paid ? "sct-c-bad" : "sct-c-ok"}')}${stat('낼 공과금', '{owed}cr', '{owed > 0 ? "sct-c-bad" : "sct-c-ok"}')}</div><p>{paid_label} · 연체 {late}회{arrear > 0 ? " · 밀린 이자 " + arrear + "cr" : ""}{relief_owed > 0 ? " · 구제 대출 " + relief_owed + "cr" : ""}</p>`
      + people.map((p) => `<p>{${p.id}_in and ${p.id}_did != "—" ? ${Q(`${p.name} — 지난 하루 `)} + ${p.id}_say : ""}</p>`).join('')));
  // 이달 값 — 병마다 오르내림을 얹은 등급별 값
  const ORDER_QTY = orderQty('order_good'), PRICE_COLS = 'minmax(0,1.4fr) repeat(5,minmax(0,1fr))';
  const MARKET_TPL = boards(
    `<div class="sct-bd sct-belt">${led('{news != "" ? "📮 " + news : "📈 " + price_when + " 시세 " + market + wx_price + rumor_say} 　 🚚 납품 주문 {order_label} 　 🏅 정제소 등급 {rank_name}', 'sct-led-run')}</div>`,
    board('', row(PRICE_COLS, ['하나 값(cr)', '특급', '상급', '보통', '하급', '{price_when}'].map((x) => `<span>${x}</span>`), 'sct-th')
      + Object.entries(GOODS).map(([j, g]) => row(PRICE_COLS, [led(`${GOOD_ICON[j]} ${j}`), ...[T.goods[j].best, ...T.goods[j].price].map((p, i) => led(`{${p} + ${g.v}_adj}`, i ? 'sct-c-ice' : 'sct-c-warn')),
        led(`{${g.v}_adj > 0 ? "▲" + ${g.v}_adj : (${g.v}_adj < 0 ? "▼" + abs(${g.v}_adj) : "―")}`, `{${g.v}_adj > 0 ? "sct-c-ok" : (${g.v}_adj < 0 ? "sct-c-bad" : "sct-c-dim")}`)])).join('')),
    cols(
      board('🚚 납품 주문', led(`{order_good == ${Q(NONE)} ? "없음" : order_good + " " + (${ORDER_QTY} - order_left) + "/" + ${ORDER_QTY}}`, 'sct-led-l sct-c-warn') + gauge(`order_good == ${Q(NONE)} ? 0 : ${ORDER_QTY} - order_left`, ORDER_QTY) + '<p>{order_label}</p>'),
      board('🏅 정제소 등급', led('{rank_name}', 'sct-led-l sct-c-ok') + `<p>명성 {fame}{rank_next > 0 ? " · 다음 등급까지 " + rank_next : " · 끝 등급"}</p><p>주문을 다 채우면 명성 ${sayHard((h) => `+${Math.round(T.fame.order * h.fame)}`)}, 상급이나 특급이 나온 날 한 사람마다 ${sayHard((h) => (h.fame === 1 ? '' : `열에 ${Math.round(h.fame * 10)}번은 `))}+${T.fame.fine}. 등급이 오르면 주문 보너스가 ${sayHard((h) => T.fame.bonus.map((b) => Math.round(b * h.order)).join(' → '))}cr로 커진다.</p><p>등급은 ${T.fame.names.map((n, k) => `${n}${k ? `(${T.fame.at[k].toLocaleString('en-US')})` : ''}`).join(' → ')}. 「${T.fame.names[T.fame.far.from]}」부터는 빚을 다 갚은 뒤의 행성 시장에 이름값이 붙는다 — 지점과 축제 간판 값 −${T.fame.far.off.join(' → ')}%, 집중 지역의 점유율이 일요일 밤마다 +${T.fame.far.pull.join(' → ')}%p 더.</p>`)),
    `<p>특급은 숙련도 ${SKILL.names[SKILL_LAST]}인 품목에서 상급 대신 가끔 나온다. ${sayHard((h) => (h.weekly ? '시세는 일요일 아침마다 예고 없이 바뀌어 한 주를 간다. 내렸으면 창고에 두고 기다려도 된다. 주문은 2주마다 바뀌고, 일요일 아침에 미리 알린다.' : '시세는 달마다, 주문은 2주마다 바뀐다. 일요일 아침에 미리 알리고 그날 밤부터 적용된다.'))} 축제 앞에는 그 축제에 쓸 대목 주문이 온다 — 보너스가 두 배고, 시세가 내려도 평소 값을 쳐준다.</p>`);
  const levelCost = (list, v) => byHard((h) => byLevel(list.map((x) => T.priced(x, h.cost)), v));   // 시설은 여기에 장인이 깎아 주는 몫(VISIT.deal)
  const onSunday = (more, label) => ({ requires: `${SUN} and relief_owed == 0${more ? ` and ${more}` : ''}`, ...(label ? { requiresLabel: `${label} · 구제 대출이 있으면 갚은 뒤에` } : {}) });
  // 🧬 배양조 앱 — 지금 탱크와 식구의 타고난 것을 위에, 고르는 칸을 아래에
  const jobsOf = (x) => byName(x, MIX.map((m) => [m.name, Q(m.job)]), '"—"'), APT_COLS = 'minmax(0,1.2fr) minmax(0,1fr) minmax(0,1.4fr)';
  const TANK_TPL = boards(cols(
    board('🧬 탱크', led('{grow_left == 0 ? "비어 있음" : grow_who + (grow_new ? " 배양 중" : " 재조정 중")}', 'sct-led-l {grow_left == 0 ? "sct-c-dim" : "sct-c-warn"}')
      + `<div class="sct-dots bt-dots">${Array.from({ length: T.tank.grow }, (_, i) => `<i class="{${i} >= grow_all ? "bt-none" : (${i} < grow_all - grow_left ? "sct-lamp" : "")}"></i>`).join('')}</div>`
      + `<p>{grow_left == 0 ? (${SUN} ? "사람과 배합을 고르고 투입한다" : "투입은 일요일에만") : grow_left + "밤 남음 — " + (tank_cold ? "탱크가 식어 오늘 밤은 못 센다. 공과금을 내면 전력이 하루 ${T.bill.back}%씩 돌아온다" : (grow_new ? "깨어나면 새 식구가 된다" : "그동안 일은 쉬고 컨디션이 오른다"))}</p>`
      + `<div class="sct-stats">${stat('탱크 온도', '{tank_temp}°C {tank_cold ? "식음" : "적정"}', '{tank_cold ? "sct-c-bad" : "sct-c-ok"}')}${stat('전력', '{power}%', `{power < ${COLD} ? "sct-c-bad" : "sct-c-ice"}`)}${stat('{grow_left > 0 ? "붙을 소질" : ""}', `{grow_left > 0 ? ${jobsOf('grow_mix')} : ""}`, 'sct-c-ok')}</div>`),
    board('🌱 소질과 숙련도', row(APT_COLS, ['이름', '소질', `${Object.keys(GOODS).join('·')}`].map((x) => `<span>${x}</span>`), 'sct-th')
      + people.map((p) => row(APT_COLS, [led(p.name, `{${p.id}_in ? "sct-c-ice" : "sct-c-dim"}`), led(`{${jobsOf(`${p.id}_apt`)}}`, `sct-led-s {${p.id}_apt == ${Q(RAW)} ? "sct-c-dim" : "sct-c-ok"}`), led(`{${p.id}_in ? ${p.id}_ranks : "—"}`, 'sct-led-s sct-c-warn')])).join('')
      + '<p>한 사람에 하나 — 재조정하면 바뀐다</p>')));
  // 🎖️ 숙련도 앱 — 사람마다 다섯 품목. 다섯 다 S면 SSSSS
  const SK_COLS = 'minmax(0,1.1fr) minmax(0,.5fr) minmax(0,1.6fr) minmax(0,1.3fr)';
  const SKILL_TPL = boards(...people.map((p) => {
    const at = (lv, k) => byLevel(k ? [...SKILL.at.slice(1), SKILL_TOP + 1] : SKILL.at, lv);
    return `<div class="sct-bd {${p.id}_in ? "" : "sk-off"}"><h4>${p.name}</h4>${led(`{${p.id}_ranks}`, `sct-led-l {${p.id}_ranks == ${Q(SKILL.names[SKILL_LAST].repeat(Object.keys(GOODS).length))} ? "sct-c-warn" : "sct-c-ice"}`)}`
      + Object.entries(GOODS).map(([j, g]) => { const lv = `${p.id}_lv_${g.v}`, sk = `${p.id}_sk_${g.v}`, top = `${lv} == ${SKILL_LAST}`;
        return row(SK_COLS, [led(`${GOOD_ICON[j]} ${j}`, 'sct-led-s'), led(`{${byLevel(SKILL.names.map(Q), lv)}}`, `{${top} ? "sct-c-warn" : (${lv} == 0 ? "sct-c-dim" : "sct-c-ok")}`), gauge(`${top} ? 1 : ${sk} / xp_x - ${at(lv)}`, `${top} ? 1 : ${at(lv, 1)} - ${at(lv)}`),
          `<span>{${top} ? "상급 셋에 하나는 특급" : "다음까지 " + ceil((${at(lv, 1)} * xp_x - ${sk}) / ${SKILL.step}) + "일"}{${p.id}_apt != ${Q(RAW)} and ${jobsOf(`${p.id}_apt`)} == ${Q(j)} ? " · 소질" : ""}</span>`]); }).join('') + '</div>';
  }), board('', `<p>불량이 안 난 날 하루씩 쌓이고 안 내려간다. 상급 확률 ${SKILL.names.map((n, i) => `${n} +${pct(SKILL.hi[i])}`).join(' · ')}%p</p>`));
  const FIELD_TPL = boards(
    cols(
      board('🧺 다음 토요일 수확', `<div class="sct-stats">${Object.entries(CROPS).map(([n, v]) => stat(n, `{${v}_plots > 0 ? "+" + (${v}_got + ${VISIT.bee(v)}) : "0"}`, `{${v}_plots > 0 ? "sct-c-ok" : "sct-c-dim"}`)).join('')}${stat('계란', '+{ranch_egg}', 'sct-c-ok')}${stat('고기', '{ranch_meat > 0 ? "+" + ranch_meat : "0"}', '{ranch_meat > 0 ? "sct-c-ok" : "sct-c-dim"}')}</div><p>농장 담당은 하루에 구획 ${T.farm.walk === 3 ? '셋' : T.farm.walk + '곳'}을 돌며 하나씩, 계란도 하나 더 거두고 사료 ${T.farm.feed}포대를 얻는다{bee_on ? ". 🐝 밭가의 벌통 덕에 1구획에서 하나 더 — ${T.events.bees.until}월까지" : ""}</p>`),
      board('🥕 지금 있는 재료', `<div class="sct-stats">${Object.entries(LARDER).map(([n, v]) => stat(n, `{${v}}`)).join('')}</div><p>칸마다 ${T.field.max}개까지, 넘치면 버려진다</p>`),
      board('🐔 목장', led('{ranch_name}', 'sct-c-warn') + '<p>매주 계란 {ranch_egg}개{upg_ranch > 0 ? " · 고기 " + ranch_meat + "개 · 먹이 사료 " + ranch_feed + "포대. 농장 담당이 있으면 고기도 하루 하나" : ". 고기는 🔧 시설에서 목장을 올려 우리를 지으면 나온다"}</p>'),
      board('🔗 재료와 생산품', `<p>${Object.entries(T.pair).map(([c, g]) => `${c} → ${g}`).join(' · ')}</p><p>한 끼에 차는 포만 — ${Object.entries(T.fill).map(([c, n]) => `${c} ${n}`).join(' · ')}</p>`)));
  // 📟 태블릿 (v1.31.0 nav: 'apps') — 탭 하나가 앱 하나. 모양은 skin.js
  /** 시설을 올려야 열리는 칸 — 바로 다음 것만 잠긴 채 보이고, 열리면 say가 나온다 */
  const grows = (lv, n, name, verb, list, say) => ({ showWhen: `${lv} >= ${n - 1}`, say: `{${lv} >= ${n} ? ${say} : "🔒 시설에서 ${name}을 ${n}단계로 올리면 ${verb}"}`, choices: Object.fromEntries(list.map((k) => [k, { when: `${lv} >= ${n}`, lock: `${name} ${n}단계부터` }])) });
  const info = (title, note, button) => ({ title, note, button });
  const works = [
    // [숫자표 이름, 변수, 아이콘, 설명]
    ['정제실', 'upg_refine', '🧪', `하루 생산 — ${Object.keys(GOODS).map((j) => `${j} ${T.goods[j].refine.slice(1).map((x) => '+' + x).join('/')}`).join(' · ')}`],
    ['숙소', 'upg_quarters', '🛏️', `밤마다 컨디션 ${T.bed.slice(1).map((x) => '+' + x).join('/')}`],
    ['부엌', 'upg_kitchen', '🍳', '재료 두 가지 요리 → 세 가지 → 별미'],
    ['창고', 'upg_store', '📦', `용량 — ${Object.keys(GOODS).map((j) => `${j} ${T.goods[j].store.join('/')}`).join(' · ')}`],
    ['가공실', 'upg_craft', '🧀', CRAFT.works],
    ['밭', 'upg_field', '🌱', `구획 ${T.field.open.join('/')}개, 구획마다 ${T.field.grow.join('/')}개`],
    ['목장', 'upg_ranch', '🐔', `${T.ranch.pens.join(' → ')}. 우리마다 매주 ${T.ranch.each}개 — 계란 · 반반 · 고기를 고른다`],
    ['보일러', 'upg_boiler', '🔥', `공과금의 연료비 하루 ${sayHard((h) => T.bill.heat.map((x) => Math.max(0, x + h.heat)).join(' → '))}cr`],
    ['욕실', 'upg_bath', '🛁', `일한 날 밤 기분 ${T.bath.slice(1).map((x) => '+' + x).join('/')}`],
    ['휴게실', 'upg_lounge', '🛋️', `대화한 날 기분 ${T.lounge.slice(1).map((x) => '+' + x).join('/')} 더 · [상점] 오락용품 두 종류씩 해금, 놀이 회복량 증가`],
    ['차고', 'upg_garage', '🛻', `나들이 기분 ${T.garage.slice(1).map((x) => '+' + x).join('/')}`],
    ['생산실', 'upg_made', '🫙', `상급이 나올 확률 ${T.made.slice(1).map((x) => '+' + pct(x)).join('/')}%p`],
    ['배양조', 'upg_tank', '🧬', '식은 밤도 셈 / 재조정 하루 단축 / 재료 덜 듦'],
    ['사무실', 'upg_office', '🗂️', `납품 주문 보너스 ${sayHard((h) => T.office.slice(1).map((x) => '+' + Math.round(x * h.order)).join('/'))}cr`],
    ['하역장', 'upg_dock', '🏗️', `사료 한 포대 ${T.dock[0]}cr → ${T.dock.slice(1).join('/')}cr`],
  ];
  const HOME = ['숙소', '부엌', '욕실', '휴게실', '차고'], byGroup = [...HOME.map((k) => works.find((w) => w[0] === k)), ...works.filter((w) => !HOME.includes(w[0]))], FULL = { 사무실: '관리 사무실' };   // 묶음 차례 — 생활 먼저
  // 산 것은 다음 입력의 [한 일]로 모델에게 간다 (v1.32.0 items[].inject)
  const built = { upg_ranch: `목장에 {${byLevel(['""', ...T.ranch.pens.map((n, i) => Q(`${eul(n)} 새로 짓고 ${eul(T.ranch.birds[i])}`))], 'upg_ranch')}} 들였다`,
    upg_field: `밭을 넓혀 {${byLevel(['""', ...T.field.open.slice(1).map((n, i) => Q(`${n}구획이 됐다 — 새 구획에는 ${eul(T.field.plots[n - 1])}`))], 'upg_field')}} 심었다`, upg_quarters: '숙소를 손봤다', upg_kitchen: '부엌을 손봐 새 요리를 할 수 있게 됐다', upg_store: '창고를 넓혔다', upg_craft: `{${byLevel(['""', ...CRAFT.built.map(Q)], 'upg_craft')}}`, upg_boiler: '보일러를 손봐 연료비가 덜 든다', upg_refine: '정제실 설비를 올렸다',
    upg_bath: '욕실을 손봤다', upg_lounge: '휴게실을 꾸몄다', upg_garage: '낡은 픽업트럭을 손봤다', upg_made: '생산실의 병입 설비를 손봤다', upg_tank: '배양조를 손봤다', upg_office: '관리 사무실을 정리하고 장부를 새로 맞췄다', upg_dock: '하역장을 넓혀 사료를 싸게 들인다' };
  const zoneNote = (z) => `매주 {${z.v}_pay}cr{${z.v} < ${z.top} ? " → " + ${byHard((h) => byLevel(T.town[z.key].slice(1).concat(0).map((x) => Math.round(x * h.town)), z.v))} + "cr · 다음엔 " + ${byLevel(T.cost[z.key].map((_, i) => Q(opensAt(z.key, i + 1))).concat('""'), z.v)} : " · 다 지었다"}`;
  const tone7 = (k) => byTemp(`ft_${k}`, (b) => Q({ 폭염: 'hot', 더움: 'warm', 한파: 'cold', 추움: 'cool' }[b.name] || 'mild'));
  const bodySay = (b) => { const s = (n) => (n > 0 ? `+${n}` : `−${-n}`); return [b.work && b.work === b.rest ? `컨디션 ${s(b.work)}` : b.work ? `일하면 컨디션 ${s(b.work)}, 쉬면 ${s(b.rest)}` : '', b.farm ? `농장은 ${s(b.farm)} 더` : '', b.water ? `수도비 ${b.water + 1}배` : '', b.heat ? `연료비 하루 +${b.heat}cr` : ''].filter(Boolean).join(' · ') || '영향 없음'; };
  const SKY_TONE = { 폭염: 'wx-n-hot', 더움: 'wx-n-warm', 선선함: 'sct-c-ok', 추움: 'sct-c-ice', 한파: 'wx-n-cold' };
  const SKY_TPL = boards(
    WX.tab.bands,
    `<div class="wx-week">${DAY7.map((k) => `<div class="wx-day wx-{${tone7(k)}} wx-{(${ahead(k)}) ? "next" : "past"}"><b>${WEEK[k - 1]}</b><i class="sct-led">{sky_i${k}}</i><strong class="sct-led sct-led-s">{ft_${k}}°</strong><small>{(${ahead(k)}) ? (sky_i${k} == "⛈️" ? "폭우" : (sky_i${k} == "🌨️" and ft_${k} >= ${BAND.추움.lo} ? "폭설" : ${byTemp(`ft_${k}`, (b) => Q(b.name))})) : "지남"}</small></div>`).join('')}</div>`,
    cols(
      board('오늘', led('{sky_icon} {sky_name} {temp}°', 'sct-c-warn') + '<p>{temp_band} — {sky_note}</p>'),
      board('알아 둘 것', `<p>맑은 날 — 농장 담당 사료 +${SKY.sunFeed}포대, 나들이 기분 +${SKY.trip.sun}</p><p>비 오는 날 — 빗물을 받아 수도비가 안 든다, 야외 나들이는 절반</p>${WX.tab.note}<p>{upg_quarters > 0 ? "숙소 " + upg_quarters + "단계 덕에 더위와 추위로 깎이는 컨디션이 " + upg_quarters + "씩 준다" : "숙소를 올리면 더위와 추위를 덜 탄다"}</p>`)),
    board('', row('', ['<span>체감</span>', '<span>기온</span>', '<span>몸에 오는 것</span>'], 'sct-th wx-t')
      + SKY.bands.filter((b) => b.name !== '포근함').map((b) => row('', [led(b.name, `sct-led-s ${SKY_TONE[b.name]}`), `<span>${b.lo > -50 ? `${b.lo}°부터` : `${BAND.추움.lo - 1}° 아래`}</span>`, `<span>${bodySay(b)}</span>`], 'wx-t')).join('')));
  const TOWN_TPL = boards(cols(
    board('🏘️ 마을 모습', led('{town_name}', 'sct-c-ok') + gauge('town_sum', 20) + `<p>구역 단계 합 {town_sum} / 20 — ${T.stages.at[1]}이면 ${T.stages.names[1]}, ${T.stages.at[2]}면 ${T.stages.names[2]}. 언덕 전망대와 마을 중심가의 풍경이 바뀐다</p>`),
    board('💰 매주 수익', led('{town_income}cr', 'sct-c-warn') + '<p>토요일 밤에 들어온다</p>'),
    board('🚶 갈 수 있는 곳', '<p>{open_places}</p>')));
  S.party = {
    label: '태블릿', icon: '📟', note: 'SECTOR 7 현장 단말', empty: EMPTY, unique: false, points: 'credits', nav: 'apps', led: true, css: SKIN.TABLET,   // unique: 같은 요리 · 같은 작물을 여러 칸에
    home: {
      bar: ['{month}월 {dom}일 {weekday}', '{tod} {sky_icon} {temp}°', '{week}주차', '🏅 {rank_name}'], right: '{credits}cr',
      todoLabel: '오늘 할 일', todoDone: '급한 일은 다 했어요',
      todo: [
        ...START.todo, UNLOCK.todo[0], UNLOCK.todo[1], DAYS.todo, ...DUN.todo, UNLOCK.todo[2], ...SIDE.todo,
        { when: 'relief_ok', text: '살림을 살 돈이 없다 — 구제 대출을 받을 수 있다', tab: 'shop', tone: 'bad' },
        { when: `${SUN} and relief_owed > 0 and credits >= relief_owed`, text: '구제 대출 {relief_owed}cr 갚기 — 갚아야 다시 투자할 수 있다', tab: 'shop', tone: 'warn' },
        { when: `${SUN} and order_left > 0 and elapsed > 0`, text: '납품 주문 {order_good} {order_left}{order_unit}, {order_due} — 창고에 {order_stock}{order_unit}', tab: 'shop', tone: 'bad' },
        { when: `${SUN} and dues > 0`, text: '이번 주 낼 돈 {dues}cr{owed <= 0 ? "" : (rent_due == 0 ? " — 공과금" : " — 이자 " + rent_due + " · 공과금 " + owed)}', tab: 'shop', tone: 'bad' },
        { when: `not (${SUN}) and owed > 0`, text: '공과금 {owed}cr가 밀렸다 — 전력이 밤마다 떨어진다', tab: 'shop', tone: 'bad' },
        { when: 'feed < feed_need', text: '오늘 먹을 사료가 모자란다 — {snow_late ? "눈에 길이 막혀 며칠 못 온다. 요리나 농장으로 버틴다" : "시키면 내일 온다"}', tab: 'mail', tone: 'bad' },
        ...BIRTH.todo, ...YE.todo,
        { when: 'parcel != ""', text: '📦 택배가 왔다 — {parcel}', tab: 'mail', tone: 'ok' },
        { when: 'lack_feed > 0 and feed >= feed_need and not (snow_a > dow)', text: '사료 — 일요일까지 {lack_feed}포대 모자란다', tab: 'mail', tone: 'warn' },
        { when: 'grow_left > 0 and tank_cold', text: '탱크가 식었다 — 공과금을 내야 날수를 센다', tab: 'tank', tone: 'bad' },
        ...people.map((p) => ({ when: `${p.id}_in and ${p.id}_part < 100`, text: `${iga(p.name)} 배가 덜 찼다 — 오늘 양 {${p.id}_part}%`, tab: 'cook', tone: 'warn' })),
        { when: 'menu_bad > 0', text: '식단 — 재료가 모자란 날 {menu_bad}일', tab: 'cook', tone: 'warn' },
        // 첫 납품 — 첫 두 주의 목표. 인수한 날(일요일)에는 재고가 있을 리 없으니 빨간 줄 대신 이것만
        { when: `begun and elapsed < 14 and (elapsed == 0 or not (${SUN})) and order_left > 0 and order_good == start_job and order_stock < order_left`, text: '첫 납품 — {order_good} {order_stock}/{order_left}{order_unit}, {order_due}. 다 채우면 +{order_bonus}cr', tab: 'market', tone: 'ok' },
        { when: `not (${SUN}) and order_left > 0 and order_stock >= order_left`, text: '납품할 몫이 다 모였다 — {order_good} {order_left}{order_unit}. 장터에서 납품하면 +{order_bonus}cr', tab: 'shop', tone: 'ok' },
        ...WORK.todo, ...LIVE.todo, ...CRAFT.todo, ...VISIT.todo, ...WX.todo, ...BOND.todo, ...VOW.todo, ...FOLK.todo, ...DATE.todo, GAMES.todo,
        { when: 'news != ""', text: '📮 {news}', tab: 'market', tone: 'ok' },
        { when: `${SUN} and elapsed > 0 and (${WEEKLY})`, text: '📈 시세가 새로 바뀌었다 — {market}', tab: 'market', tone: 'ok' },
        { when: `${SUN} and hot_days >= 2`, text: '다음 주 폭염 {hot_days}일 — 쉬는 날을 늘릴지 보기', tab: 'crew', tone: 'warn' },
        { when: `${SUN} and cold_days >= 2`, text: '다음 주 한파 {cold_days}일 — 쉬는 날 보기. 공과금도 더 나온다', tab: 'crew', tone: 'warn' },
        { when: SUN, text: '다음 주 배정 확인하기', tab: 'crew', tone: 'ok' },
        ...(cands.length ? [{ when: `${SUN} and grow_left == 0 and relief_owed == 0 and (${cands.map((p) => `not ${p.id}_in`).join(' or ')}) and spare_cash >= grow_cost`, text: '새 식구를 키울 돈이 모였다 — 낼 것 빼고 {spare_cash}cr', tab: 'tank', tone: 'ok' }] : []),
        { when: `${SUN} and trip_left > 0 and not trip_new`, text: '안 가 본 나들이 장소가 {trip_left}곳 있다', tab: 'trip', tone: 'ok' },
        ...PLANET.todo, ...VOYAGE.todo,
        { when: `${SUN} and relief_owed == 0 and spare_cash >= town_min`, text: '밀브룩에 투자할 수 있다 — 낼 것 빼고 {spare_cash}cr', tab: 'town', tone: 'ok' },
      ],
    },
    tabs: [
      START.tab,
      { id: 'crew', label: '주간 배정', icon: '📅', sub: '{sky_week}', panel: 'schedule' },
      WORK.tab,
      { id: 'talk', label: '메신저', icon: '💬', panel: 'messenger' },   // 숫자는 안 읽은 톡, 밑글은 마지막 말 — 엔진이 채운다
      BOND.tab, VOW.tab, BIRTH.tab,
      LIVE.tab,
      GAMES.tab,
      PAPER.tab,
      DAYS.tab,
      { id: 'sky', label: '일기예보', icon: '🌤️', sub: `{${SUN} ? "다음 주 " : ""}{sky_week}`, note: '일요일 아침에 다음 한 주가 나온다. 예보는 늘 맞는다 — 쉬는 날과 나들이를 여기에 맞춘다.', actions: WX.tab.actions, actionInfo: WX.tab.actionInfo, template: SKY_TPL },
      {
        id: 'cook', label: '식단', icon: '🍳', view: 'board', badge: 'menu_bad', sub: `${Object.entries(LARDER).map(([n, v]) => `${n} {${v}}`).join(' · ')}`,
        note: `하루에 하나, 다 같이 먹는다. 재료는 한 사람에 하나씩. 안 바꾸면 다음 주에도 그대로. 비운 날과 일요일은 사료(포만 +${T.fill.사료}). ★ = 이번 주에 만드는 것 모두에게 맞는 요리. 요일 끝의 「그날」은 [주간 배정]에서 그날 맡긴 일.`,
        slots: COOK_DAYS.map((d, i) => ({ var: `menu_${i + 1}`, label: `${d}요일`, say: `{menu_${i + 1}_say}{dow > ${i + 1} ? "" : (${dayOff(i + 1)} ? " — 그날은 쉬는 날" : count(jobs_${i + 1}) == 0 ? " — 그날은 다 쉰다" : " — 그날 " + ${dots(JOBS.map((j) => [`has(jobs_${i + 1}, ${Q(j)})`, Q(j)]))})}`, bad: `(dow == 0 or ${i + 1} >= dow) and menu_${i + 1} != ${Q(EMPTY)} and not cook_${i + 1}` })),
        choices: Object.fromEntries(DISHES.map(([k, d]) => [k, { group: DISH_GROUP[d.lv], note: `{${Object.entries(GOODS).filter(([j]) => !(d.up[j] > 0)).map(([, g]) => `on_${g.v} == 0`).join(' and ')} and on_any > 0 ? "★ " : ""}${dishSay(d)}`, ...(d.lv ? { when: `upg_kitchen >= ${d.lv}`, lock: `부엌 Lv${d.lv}부터` } : {}) }])),
      },
      {
        id: 'field', label: '밭·목장', icon: '🌱', sub: `토요일 밤에 구획마다 {plot_grow}개{plot_got < plot_grow ? (wx_sat == "장마" ? " · 장마라 1~${T.field.low}구획은 " : " → 가뭄이라 ") + plot_got + "개" : ""}`, note: '구획마다 작물 하나, 우리마다 계란이나 고기. 다음 주 식단을 보고 미리 정한다.',
        // 다음에 열릴 칸까지만 보인다 — 잠긴 칸의 고르는 단추는 skin.js가 감춘다
        slots: [...PLOTS.map((id, i) => ({ var: id, label: `${i + 1}구획`, ...(plotLv(i) ? grows('upg_field', plotLv(i), '밭', '열린다', Object.keys(CROPS), '""') : { say: `{wx_sat == "장마" and plot_got < plot_grow ? "🌧️ 낮은 땅이라 이번 토요일은 " + plot_got + "개" : ""}` }) })),
          ...PENS.map((id, i) => ({ var: id, label: `${PEN_ICON[i]} ${T.ranch.pens[i]}`, keep: true, ...grows('upg_ranch', i + 1, '목장', '생긴다', PEN, `(${id} == "반반" ? "매주 계란 ${T.ranch.each / 2}개 · 고기 ${T.ranch.each / 2}개" : "매주 " + ${id} + " ${T.ranch.each}개")`) }))],
        template: FIELD_TPL,
      },
      {
        id: 'shop', label: '장터', icon: '🚚', badge: `${SUN} ? (order_left > 0 ? 1 : 0) + (dues > 0 ? 1 : 0) : (owed > 0 or arrear > 0 ? 1 : 0)`, sub: `{${SUN} ? "오늘 트럭이 와 있다" : "트럭은 일요일에 온다"}`,
        page: '출하 · 납부', actions: ['deliver', ...SHOP_ACTIONS.flatMap((a) => (a.id === 'pay_interest' ? ['sell_craft', a.id] : [a.id]))],
        actionInfo: {
          // 다섯 품목은 늘 보인다 — 숨기면 처음 하는 사람은 파는 곳이 없는 줄 안다(2026-12-24, 유저). 못 누르는 까닭은 단추에 적는다
          deliver: info('납품 주문', '{order_label}{order_left > 0 and cast_up > 0 ? " · 물건값에는 방송 덤 +" + cast_up + "%" : ""}', '{order_left <= 0 ? "남은 주문 없음" : (order_stock <= 0 ? "재고 없음" : "납품하기")}'),
          ...Object.fromEntries(Object.entries(GOODS).map(([j, g]) => [`sell_${g.v}`, info(`${j} 출하`, `{${g.v} > 0 ? ${g.v} + ${Q(`${g.unit} — `)} + price_when + " 시세로 " + ${g.v}_worth + "cr" + ${promoSay(`${g.v}_worth`)} + (order_good == ${Q(j)} and order_left > 0 ? " (주문 몫부터 채운다)" : "") : ${Q(`주간 배정에서 ${j} 담당을 두면 쌓인다 · `)} + price_when + ${Q(` 시세는 보통 등급 1${g.unit}에 `)} + (${T.goods[j].price[1]} + ${g.v}_adj) + "cr"}`, `{${g.v} <= 0 ? "재고 없음" : (${SUN} ? "출하하기" : "일요일에 출하")}`)])),
          sell_craft: CRAFT.sellInfo,
          pay_interest: info('이번 주 낼 돈', '{rent_full == 0 ? "" : "이자 " + (interest_paid ? "냈다" : (interest > 0 ? interest + "cr" : (debt > 0 ? "없음 — 첫 이자는 5월 6일" : "없음"))) + (arrear > 0 ? " + 밀린 것 " + arrear + "cr" : "") + " · "}공과금 {owed > 0 ? owed + "cr (" + owed_say + ")" : (bill_acc > 0 ? "토요일 밤에 고지서" : (wk_bill > 0 ? "냈다" : "아직 없다"))}. {rent_full == 0 ? "" : (arrear > 0 ? "오늘 밤을 넘기면 " + seize_next + "cr을 소지금에서 강제로 거둬 가고, " : "이자를 안 내고 일요일을 넘기면 독촉장이 오고, ")}공과금이 밀리면 전력이 떨어진다', `{dues <= 0 ? "낼 돈 없음" : (${SUN} ? dues + "cr 내기" : "일요일에 내기")}`),
          pay_arrear: { ...info(DUN.info.name, DUN.info.text, DUN.info.button), showWhen: DUN.info.showWhen },
          pay_bill: { ...info('공과금만 내기', '{owed_say}', '{owed}cr 내기'), showWhen: `owed > 0 and (not (${SUN}) or credits < dues)` },
          relief: { ...info('구제 대출', `살림을 살 돈이 없다. 협동조합이 모자란 한 주 치를 외상으로 실어다 준다 — {relief_n == 0 ? "" : (relief_n == 1 ? "두 번째라 " : "여러 번 빌려 ")}살림값의 {relief_rate}배, {relief_cost}cr를 나중에 갚는다. 갚을 때까지 시설 · 마을 · 배양에 돈을 못 쓴다. {relief_n < ${T.relief.rates.length - 1} ? "다음엔 더 비싸지고, " : ""}${T.relief.calm}주 동안 안 빌리면 ${T.relief.rates[0]}배로 돌아간다`, '외상으로 받기'), showWhen: 'relief_ok' },
          pay_relief: { ...info('구제 대출 갚기', '갚으면 다시 투자할 수 있다. 다음 주 살림부터 채우고 갚는다', '{relief_owed}cr 갚기'), showWhen: 'relief_owed > 0' },
          pay_principal: info('원금 갚기', `{${NO_RENT} and debt > 0 ? (rent_full == 0 ? "첫 달은 모아 두거나 시설 · 밀브룩에 쓴다. 이자가 없는 빚이라 서두를 것 없다. 5월 6일부터 갚을 수 있다" : "4월에는 이자가 없어 갚아도 덜 나가는 돈이 없다. 지금은 모아 두거나 시설 · 밀브룩에 쓰고, 첫 이자가 나오는 5월 6일부터 갚는다") : "빚 " + debt_say + (rent_full == 0 ? "cr — 이자가 없으니 여유 있을 때 갚는다" : "cr — 갚은 만큼 다음 주 이자가 준다")}`, `{debt <= 0 ? "빚 없음" : (${NO_RENT} ? "5월 6일부터" : ${SUN} ? min(500, debt) + "cr 갚기" : "일요일에 갚기")}`),
          pay_big: { ...info('원금 크게 갚기', '한 번에 5,000cr. 시설과 식구에 쓸 돈은 남겨 둔다', `{${SUN} ? "5,000cr 갚기" : "일요일에 갚기"}`), showWhen: `not ${NO_RENT} and debt > 5000` },
          pay_all: { ...info('남는 돈 모두 갚기', '이번 주 낼 돈과 모자란 사료값만 남긴다. 지금이면 {max(0, min(spare_cash, debt))}cr', `{not (${SUN}) ? "일요일에 갚기" : (spare_cash <= 0 ? "남는 돈 없음" : min(spare_cash, debt) + "cr 갚기")}`), showWhen: `not ${NO_RENT} and debt > 0` },
        },
      },
      SIDE.tab,
      CRAFT.tab,
      { id: 'ledger', under: 'shop', label: '정산서', icon: '📒', template: boards(LEDGER) },
      SHOP.tab,
      { id: 'market', label: '시세·주문', icon: '📈', sub: '{price_when} {market}{wx_price}{rumor_say}', template: MARKET_TPL },
      { id: 'store', label: '창고·장부', icon: '📦', sub: `${Object.entries(GOODS).map(([j, g]) => `${j} {${g.v}}`).join(' · ')}`, template: STORE_TPL },
      { id: 'skill', label: '숙련도', icon: '🎖️', sub: `{${people.reduceRight((rest, p) => `(start_who == ${Q(p.name)} ? ${Q(`${p.name} `)} + ${p.id}_ranks : ${rest})`, '""')}}`, note: '자주 만들수록 오른다. 한 가지에 집중하면 강점이 되고, 안 한 것은 약점으로 남는다.', template: SKILL_TPL },
      FEATS.tab,
      {
        id: 'works', label: '시설', icon: '🔧', sub: '{craft_deal ? "🔨 떠돌이 장인 — 일요일 공사 하나가 4분의 1 싸다" : "일요일에만 올린다"}',
        items: byGroup.map(([k, id, icon, note]) => ({ var: id, label: FULL[k] || k, icon, note: id === 'upg_craft' ? `${note}{seq and upg_craft == 0 ? " · 지으면 [가공실] 앱이 열린다" : ""}` : note, group: HOME.includes(k) ? '생활' : '일터', inject: `[시설] ${built[id]}.`, max: T.cost[k].length, cost: VISIT.deal(levelCost(T.cost[k], id)), tally: 'work_paid',
          // 하루 연료는 1kg 아래로 안 내려간다 — 더 줄일 데가 없으면 안 판다
          ...(id === 'upg_boiler' ? onSunday('', '일요일에만') : onSunday('', '일요일에만')) })),
      },
      {
        id: 'town', label: '밀브룩', icon: '🏘️', sub: '{town_name} · 매주 {town_income}cr', note: '구역에 투자하면 매주 고정 수익이 들어오고 새 장소가 열린다. 투자는 일요일에만.', template: TOWN_TPL,
        items: ZONES.map((z) => ({ var: z.v, label: z.label, icon: z.icon, note: zoneNote(z), max: z.top, cost: levelCost(T.cost[z.key], z.v), ...onSunday('', '일요일에만'),
          inject: `[밀브룩] ${z.label} 구역에 투자했다 — 새로 문을 연 곳: {${byLevel(['""', ...T.cost[z.key].map((_, i) => Q(opensAt(z.key, i + 1)))], z.v)}}. 문 여는 날의 모습을 이번 글에 짧게라도 보여 줘라: {${byLevel(['""', ...T.cost[z.key].map((_, i) => Q(TOWN.openingOf(z.key, i + 1)))], z.v)}}` })),
      },
      {
        id: 'trip', label: '나들이', icon: '🚶', view: 'board', sub: '{trip_label} · 🌤️ {sky_week}',
        note: `쉬는 날, 그날 쉬는 사람이 다 같이 다녀온다. 안 바꾸면 다음 주에도 그대로. 처음 가는 곳은 기분 +${T.trip.first} 더, 문 연 첫 주면 +${T.trip.fresh} 더. 비우면 숙소에서 쉰다. 맑은 날은 +${SKY.trip.sun}, 비 오는 날 야외는 절반. ${DATE.tab.note}`, actions: DATE.tab.actions, actionInfo: DATE.tab.actionInfo,
        slots: [{ var: 'trip', label: '쉬는 날 갈 곳', say: `{trip == ${Q(EMPTY)} ? "숙소에서 쉼" : "기분 +" + (trip_base + (trip_new ? ${T.trip.first} : 0) + (trip_fresh ? ${T.trip.fresh} : 0) + ${byLevel(T.garage, 'upg_garage')})}` }, ...DATE.tab.slots],
        choices: Object.fromEntries(TRIPS.map((p) => [p.name, { note: `기분 +{${p.mood}}{${p.been} ? "" : " · 처음이면 +${T.trip.first} 더"}${p.lv ? `{${VISIT.freshAt(p.name)} ? " · 🎀 문 연 첫 주 +${T.trip.fresh}" : ""}` : ''}${SKY.trip.coolAt.includes(p.name) ? ` · 더운 날 +${SKY.trip.cool}` : ''}${SKY.trip.warmAt.includes(p.name) ? ` · 추운 날 +${SKY.trip.warm}, 비가 와도 그대로` : ''}`, ...(p.lv ? { when: TOWN.openWhen(p), lock: `${TOWN.ZONES[p.zone].label} Lv${p.lv}부터` } : {}) }])),
      },
      ...PLANET.tabs, VOYAGE.tab,
      { id: 'map', label: '지도', icon: '🗺️', panel: 'map', sub: '지금 {location}' },
      START.helpTab(board, boards, [UNLOCK.board(board)]),
      {
        id: 'tank', label: '배양조', icon: '🧬', sub: '{grow_label}', badge: 'grow_left > 0 and tank_cold ? 1 : 0', view: 'board', top: true, template: TANK_TPL,
        note: `새 식구를 깨우거나(배양) 있는 식구의 소질을 바꾼다(재조정). 소질을 단 품목은 숙련도가 ${T.skill.fast}배 빨리 오르니, 오래 맡길 일에 맞춰 고른다.`,
        slots: [
          { var: 'tank_pick', label: '누구를', say: '{pick_new ? "배양 — 새 식구" : "재조정 — 소질 바꾸기"}', keep: true, showWhen: 'grow_left == 0' },
          { var: 'mix_pick', label: '배합', say: `{${jobsOf('mix_pick')}}`, bad: 'not mix_ok', keep: true, showWhen: 'grow_left == 0' },
        ],
        choices: {
          ...Object.fromEntries(people.map((p) => [p.name, { note: `{${p.id}_in ? "재조정 — " + tune_say + ". 돈은 안 든다" : "배양 — 열네 밤, 2주 뒤 일요일 아침에 깨어난다. " + grow_cost + "cr"}` }])),
          ...Object.fromEntries(MIX.map((m) => [m.name, {
            note: `${m.crop} {mix_need}개 (지금 {${LARDER[m.crop]}}) → 소질 ${m.job}`,
            when: `${LARDER[m.crop]} >= mix_need`, lock: `${iga(m.crop)} {mix_need - ${LARDER[m.crop]}}개 모자란다 → 소질 ${m.job}`,
          }])),
        },
        actions: TANK_ACTIONS.map((a) => a.id),
        actionInfo: {
          ...Object.fromEntries(cands.map((p) => [`grow_${p.id}`, {
            ...info(`${p.name} 배양 · {mix_pick} 배합`, `{mix_ok ? mix_pay : "재료가 모자란다"} · 넣고 나면 {credits - grow_cost}cr — 키우는 동안 한 주에 사료 7포대 {7 * feed_price}cr와 수도비 ${7 * T.bill.water}cr가 더 든다. {interest > 0 ? "이자 " + interest + "cr와 " : ""}공과금 {bill_acc > 0 ? bill_acc : due_water + due_power + due_heat}cr도 남겨 둘 것. 넣으면 끝날 때까지 못 뺀다{relief_owed > 0 ? " · 🔒 구제 대출을 갚은 뒤에" : ""}`, `{${SUN} ? grow_cost + "cr 투입" : "일요일에 투입"}`),
            showWhen: `grow_left == 0 and tank_pick == ${Q(p.name)} and not ${p.id}_in` }])),
          ...Object.fromEntries(people.map((p) => [`tune_${p.id}`, {
            ...info(`${p.name} 재조정 · {mix_pick} 배합`, `{${p.id}_apt == mix_pick ? "⚠ 이미 " + ${jobsOf('mix_pick')} + " 소질이다" : ${jobsOf('mix_pick')} + " 숙련도가 ${T.skill.fast}배 빨리 오르게 된다"} · {mix_ok ? mix_pay : "재료가 모자란다"} · {tune_say}. 넣으면 끝날 때까지 못 뺀다`, `{${SUN} ? "투입하기" : "일요일에 투입"}`),
            showWhen: `grow_left == 0 and tank_pick == ${Q(p.name)} and ${p.id}_in` }])),
        },
      },
    ],
  };

  UNLOCK.gate(S.party);   // 🔓 새 판은 꼭 쓰는 앱만 열고 시작한다 — 탭과 그 탭으로 가는 할 일에 문을 단다(unlock.js)

  // ═══ 🗺️ 지도 ═══ 세 장 — 정제소 · 밀브룩 · 행성(완납 뒤에 이정표가 생긴다). 태블릿 앱으로 들어간다
  S.map = TOWN.buildMap(SKIN.MAP, VOYAGE.map);

  // ═══ 💬 톡방 ═══ 식구 · 거래처. 태블릿 앱으로 들어간다. 표는 talk.js
  S.messenger = buildTalk({ people, SUN, NONE, orderQty, unitOf: (x) => byGood(x, (j, g) => Q(g.unit), '""'), buyers: BUYERS, more: [...UNLOCK.notices, ...DAYS.notices, ...VISIT.notices, ...WX.notices, ...BOND.notices, ...FOLK.notices, ...PAPER.notices, ...DUN.notices, ...LIVE.notices, ...PLANET.notices, ...VOYAGE.notices] });
  S.calendar = DAYS.calendar;

  // ═══ 사건 · 난이도 ═══
  // 게이지 — 작중 시간으로 찬다(채팅 속도가 빈도를 정하지 않게). 하루 8이면 평균 보름 남짓에 한 번꼴, 터진 뒤 이틀은 안 찬다. 지옥은 나쁜 일이 끼는 만큼 더 빨리 찬다(levels의 pace).
  // ⏩는 사건 날을 미리 보고 그 아침에서 선다. 사건 표는 events.js. 식구 사이의 사건은 제 줄기로 따로 찬다(folk.js) — ⏩로 건너뛴 날은 안 센다.
  S.rules = {
    onTurn: [...DAYS.onTurn, ...BIRTH.onTurn, ...FOLK.onTurn, ...VOYAGE.onTurn, ...GAMES.onTurn, SIDE.onTurn],
    randomEvents: { gauge: { perDay: byHard((h) => h.pace), jitter: 0.5, cooldown: 2 }, streams: [FOLK.stream], gap: FOLK.gap, table: [...HAPPEN.table, ...FOLK.table] },
    events: [
      { ...START.begin, effects: [...START.begin.effects, ...UNLOCK.begin, ...VISIT.begin, ...people.map((p) => ({ set: `${p.id}_birth`, expr: `start_who == ${Q(p.name)} and elapsed == 0 ? year + "-" + month + "-" + dom : ${p.id}_birth` }))] },   // 첫 사람은 인수하는 날 아침에 깨어난다
      // 하던 판의 옛 난이도 이름 — 숙련도는 드는 날이 늘어난 만큼 같이 늘려 등급을 지킨다
      ...Object.entries(LV.OLD).map(([was, now], i) => ({ id: `old_hard${i || ''}`, when: `difficulty == ${Q(was)}`, effects: [...people.flatMap((p) => Object.values(GOODS).map((g) => ({ set: `${p.id}_sk_${g.v}`, expr: `${p.id}_sk_${g.v} * ${LV.ALL[now].xp}` }))), { set: 'difficulty', expr: Q(now) }] })),
      ...DAYS.events, ...BIRTH.events, ...YE.events, ...WX.events,
      // 첫 시세와 첫 주문 — 첫 응답 뒤에 굴린다(시작 상태는 못 굴린다). 시세·주문이 없던 판에 새 봇을 덮어도 여기서 들어온다
      { id: 'first_news', when: `order_good == ${Q(NONE)}`, notify: '관리 사무실 책상에 이달 시세표와 납품 주문서가 놓여 있었다 — 내용은 현황의 시세와 납품 주문대로다.',
        effects: [
          { set: 'news_roll', expr: MARKET_ROLL }, { set: 'market', expr: MARKET_BY_ROLL },
          { set: 'news_roll', expr: `rand(1, ${GOOD_NAMES.length})` }, { set: 'order_good', expr: `elapsed < 7 ? start_job : ${byRoll(GOOD_NAMES, 'news_roll')}` },   // 첫 주문은 미리 맡긴 배합의 품목 — 시작 보너스이자 첫 목표 (유저 2026-12-24)
          { set: 'order_left', expr: orderQty('order_good') },
          { set: 'order_weeks', expr: `${SUN} ? ${T.order.every + 1} : ${T.order.every}` }, { set: 'order_span', expr: 'order_weeks' }, { set: 'order_feast', expr: '""' }, { set: 'feast_next', expr: '""' },   // 일요일에 들어오면 그날은 안 센다
          { set: 'order_next', expr: Q(NONE) },   // 첫 턴부터 ⏩로 와서 토요일에 굴린 예고가 있으면 비운다 — 방금 온 주문을 그날 밤에 덮지 않게
        ] },
      ...HAPPEN.events, ...WORK.events, ...DATE.events, ...VOYAGE.events, ...VOW.events, ...FOLK.events, ...STORY.events,
      ...DUN.events, ...UNLOCK.events, ...GAMES.events, ...SIDE.events,
      { id: 'debt_clear', when: 'debt <= 0', once: true, effects: [], notify: '중앙신용청에서 완납 증명서가 왔다 — 정제소의 빚이 모두 청산됐다.' },
      ...T.fame.names.slice(1).map((name, i) => ({ id: `rank_${i + 1}`, when: `rank >= ${i + 1}`, once: true, effects: [],
        notify: `섹터 7 협동조합 소식지에 정제소 이야기가 실렸다 — 이제 '${name}'${iga(name).slice(-1) === '이' ? '으로' : '로'} 불린다.${i + 1 >= T.fame.far.from ? ' 섹터 7 밖에서도 이름이 먼저 가 있다 — 다른 지역에 지점과 축제 간판을 낼 때 전보다 싸게 자리를 얻는다.' : ''}` })),
      { id: 'town_mid', when: 'town_stage >= 1', once: true, effects: [], notify: '밀브룩이 달라졌다 — 흙길이 포장되고 새 집과 가게가 늘었다. 저녁이면 길을 따라 가로등이 켜진다.' },
      { id: 'town_late', when: 'town_stage >= 2', once: true, effects: [], notify: '밀브룩이 몰라보게 커졌다 — 언덕 전망대에서 내려다보면 밤에도 불빛이 끊이지 않는다.' },
      ...cands.map((p) => ({ id: `${p.id}_wake`, when: `${p.id}_in and start_who != ${Q(p.name)}`, once: true, effects: [DAYS.born(p), PAPER.born(p)],   // 첫 사람은 프롤로그가 깨운다. 태어난 날이 달력에 적힌다
        notify: `배양조의 물이 빠지고 ${iga(p.name)} 눈을 떴다 — 오늘부터 정제소의 새 식구다. 첫 만남 장면으로 그려라.` })),
      ...people.map((p) => ({ id: `${p.id}_faint`, when: `${p.id}_down > 0`, effects: [], notify: `${iga(p.name)} 지쳐 쓰러졌다 — 며칠은 일을 못 하고 누워 있어야 한다.` })),
    ],
  };
  // 새 시작 프리셋은 없다 — 난이도까지 첫 화면에서 고른다(start.js). 난이도 = numbers.js의 levels(값 · 생산량 · 이자 · 품질 · 시세 · 사건 속도). 지옥에만 있는 사건은 events.js의 hell_*
  S.directives = [...START.directives, ...WORK.directives, ...DATE.directives, ...VOW.directives, ...BIRTH.directives, ...YE.directives, ...FOLK.directives, ...WX.directives, ...PLANET.directives, ...VOYAGE.directives, ...GAMES.directives];

  // ═══ 상태창 · 현황 · 지시문 · 보조 ═══
  // 상태창은 화면용, 메인이 값을 받는 통로는 promptState.template뿐(금지 #9). 자리표시자는 식 값 그대로라 단위를 직접 쓴다.
  const bar = { max: 100 }, tone = (id) => ({ bar, color: `${id} < 40 ? "#ff9aa8" : (${id} < 60 ? "#ffdf9e" : "#8fdcd2")` });
  S.statusUI = {
    mode: 'auto', layout: 'tabs', customCSS: SKIN.STATUS, actionHint: 'off', start: true, panels: true, startTemplate: START.template, startText: START.text,   // 새 채팅의 인사말 밑에도, [태블릿]과 같이 (v1.49.0 — 처음 하는 사람은 여는 곳을 몰랐다)
    groups: [
      { label: '오늘', items: [{ var: 'date' }, { var: 'weekday', label: '요일' }, { var: 'tod' }, { var: 'week' }, { var: 'next_day', label: '달력', showWhen: 'next_day != ""' }, { var: 'dish_today' }, { var: 'location' }, { var: 'sky_name' }, { var: 'temp' }, { var: 'temp_band' }, { var: 'todo_line' }] },
      ...people.map((p) => ({
        label: p.name, showWhen: `${p.id}_in`,
        items: [{ var: `${p.id}_now`, label: '오늘' }, { var: `${p.id}_cond`, label: '컨디션', ...tone(`${p.id}_cond`) }, { var: `${p.id}_mood`, label: '기분', ...tone(`${p.id}_mood`) },
          { var: `${p.id}_sat`, label: '포만', ...tone(`${p.id}_sat`) }, { var: `${p.id}_tie`, label: '사이' }, { var: `${p.id}_int`, label: '친밀도', bar }, { var: `${p.id}_ranks`, label: `숙련도(${Object.keys(GOODS).join('·')})` }, { var: `${p.id}_say`, label: '지난 하루' }],
      })),
      { label: '창고', items: [...Object.values(GOODS).map((g) => ({ var: g.v })), { var: 'craft_say', showWhen: 'craft_say != ""' }, { var: 'feed' }, ...Object.values(LARDER).map((id) => ({ var: id }))] },
      { label: '공장', items: [{ var: 'power', bar }, { var: 'tank_temp' }, { var: 'upg_refine' }, { var: 'upg_boiler' }, { var: 'upg_quarters', label: '숙소' }, { var: 'upg_kitchen', label: '부엌' }, { var: 'upg_store', label: '창고' }, { var: 'upg_field', label: '밭' }, { var: 'ranch_name' }, { var: 'craft_now', showWhen: 'upg_craft > 0' }, { var: 'grow_label' }] },
      { label: '마을', items: [{ var: 'town_name' }, { var: 'town_income' }, ...ZONES.map((z) => ({ var: z.v, label: z.label, bar: { max: z.top } })), { var: 'trip_label' }] },
      { label: '장부', items: [{ var: 'credits' }, { var: 'debt_say' }, { var: 'interest' }, { var: 'paid_label' }, { var: 'owed' }, { var: 'late' }, { var: 'arrear', showWhen: 'arrear > 0' }, { var: 'wk_net', label: '이번 주 순수익' }, { var: 'relief_owed', showWhen: 'relief_owed > 0' }, { var: 'market' }, { var: 'order_label' }, { var: 'rank_name' }, { var: 'fame' }, { var: 'subs', showWhen: 'subs > 0' }, { var: 'pl_pay', showWhen: 'pl_on' }] },
    ],
  };
  // 식구가 아닌 사람의 줄은 통째로 빈다 — 이름도 안 나간다
  const lineIf = (p) => `{${p.id}_in ? "${p.name}: 오늘 " + ${p.id}_now + " · 컨디션 " + ${p.id}_cond + " · 기분 " + ${p.id}_mood + " · 포만 " + ${p.id}_sat + " · 매니저와는 " + ${p.id}_tie + "(" + ${p.id}_int + "/100) · 담당 숙련도 " + ${p.id}_skill + " · 지난 하루 " + ${p.id}_say : ""}`;
  S.promptState = {
    template: [
      '[현황] {date}({weekday}) {tod} · {week}주차 · 장소 {location} · {vy_on != "" ? "밀브룩 " : ""}날씨 {sky_name} {temp}°C({temp_band}) · 오늘 식탁 {dish_today}',
      '{vy_on != "" ? "" : "몸과 날씨: " + sky_note}', WX.line,
      ...people.map(lineIf),
      `창고(팔 것): ${Object.entries(GOODS).map(([j, g]) => `${j} {${g.v}}${g.unit}`).join(' · ')}${CRAFT.stock} / 먹을 것: 사료 {feed}포대 · ${Object.entries(LARDER).map(([n, v]) => `${n} {${v}}`).join(' ')}{parcel != "" ? " / 오늘 아침 온 택배: " + parcel : ""}`,
      `공장: 전력 {power}% · 탱크 {tank_temp}°C · 밭 {plots_open}구획 · 목장 {ranch_name}${CRAFT.line} · 배양조 {grow_label}`,
      '{works_say != "" ? "손본 시설(숫자는 단계 — 클수록 새것이다): " + works_say + ". 여기 없는 시설은 물려받은 낡은 그대로다" : ""}',
      `장부: 소지금 {credits}cr${DUN.minus} · 빚 {debt_say}cr · 이번 주 이자 {interest}cr({paid_label}){owed > 0 ? " · 공과금 고지서 " + owed + "cr" : ""} · 연체 {late}회${DUN.line}{relief_owed > 0 ? " · 협동조합 외상 " + relief_owed + "cr" : ""}`,
      '시세: {price_when} {market}{wx_price}{rumor_say} (하나에 cr) · 납품 주문: {order_label} · 정제소 등급 {rank_name}',
      DAYS.line,
      '밀브룩: {town_name} · 갈 수 있는 곳 {open_places} · 쉬는 날 {trip_label}', VISIT.line,
      '{news != "" ? "소식: " + news : ""}', ...LIVE.lines, GAMES.line, SIDE.line, ...UNLOCK.lines, PLANET.line, VOYAGE.line,
    ].join('\n'),
    systemGuide: [
      '[결] 담백한 시골 공장 경영 — 청구서·사료·전기세·배치 등급·상환일처럼 손에 잡히는 것을 쓴다. SF 스펙터클과 신파는 뺀다. 가까운 사이는 [사이]에 적힌 만큼만, 과장 없이.',
      ALWAYS,
      '[숫자] 생산량·품질·재고·돈·시세·주문·등급은 시스템이 정한다 — 현황의 숫자와 등급을 그대로 쓰고 지어내지 마라.',
      '[물가] 1cr은 요즘 돈 1,000원쯤이다 — 커피 4 · 식당 한 끼 10 · 잘 차린 저녁 25 · 꽃 한 다발 20 · 온천 12 · 놀이공원 하루 35 · 여관 하룻밤 70 · 작업복 45 · 일꾼 하루 품 90 · 마을 사람 한 달 벌이 2,500 · 중고 트럭 4,000cr. 나들이에서 쓴 잔돈은 말로만 하고 장부의 돈은 그대로 둔다.',
      '[사람] 정제소의 바이오로이드는 현황에 줄이 있는 사람뿐이다 — 새 바이오로이드를 지어내거나 합류시키지 마라.',
      '[개인 의뢰] 외부에서 정제소 물건을 따로 구할 때는 품목과 수량, 기한을 구체적으로 제안할 수 있다. 매니저의 대답은 사용자에게 맡긴다. 수락·거절·납품·입금은 현황과 장터 처리 기록에 찍힌 만큼만 묘사한다.',
      '[메신저] 정제소 식구와 거래처는 낡은 벽 단말의 메신저로도 연락한다 — 오간 톡은 [메신저]에 적힌 것만 사실이다.',
      '[달력] 오늘이 무슨 날인지와 이레 안의 일은 현황의 달력 줄에 있는 것만 사실이다. 다가오는 명절과 생일, 약속은 자연스럽게 말에 섞되 날짜를 지어내지 마라.',
      '[마을] 밀브룩에서 갈 수 있는 곳은 현황에 적힌 곳뿐이다 — 거기 없는 시설은 아직 생기지 않았다. 쉬는 날 나들이는 현황대로 다녀온 것으로 친다.',
      '[장면] 지금 이 자리에서 벌어지는 일을 끝까지 그리고 거기서 멈춰라. 하루나 장면을 넘길지는 유저가 정한다. 밤이 깊어도 현황이 밤이면 아직 그날 밤이다.',
    ].join('\n'),
  };
  // 보조는 기록자 — 서사가 정하는 것만. 하루 넘김은 day_passed(🌙 대리 정산)가 자동으로 붙는다
  S.updater = {
    allow: [
      { id: 'skip_min', maxGain: 720 }, ...DAYS.allow, ...SIDE.allow, ...VISIT.allow, ...LIVE.allow,
      // 아직 없는 장소로는 장면이 안 옮겨 간다. 다른 행성은 여행 단추로만 가고, 가 있는 동안에는 단추로만 돌아온다(voyage.js)
      { id: 'location', when: 'vy_on == ""', values: Object.fromEntries([...TOWN.LIST.filter((p) => p.lv).map((p) => [p.name, TOWN.openWhen(p)]), ...STARS.map((p) => [p.at, 'false'])]) },
      ...people.flatMap((p) => [
        { id: `${p.id}_int`, maxGain: 3, maxLoss: 5, ...gate(p) },
        { id: `${p.id}_care`, maxGain: 3, maxLoss: 5, ...gate(p) },
      ]),
    ],
  };

  // ═══ 🎬 VN 무대 ═══ 그림은 무대로, 글은 대사창으로. 배경은 장소·시각·날씨로 심코어가 고른다.
  // 칸 크기·배치는 플러그인 기본값. 한 장짜리 실내는 bg.boiler.day.clear → bg.boiler로 떼어 찾는다.
  S.vn = {
    on: true, layout: 'center',   // 전체화면 = 가운데 기둥(상태창 · 대화창 · 단추), 양옆 인물 (유저 2026-12-22)
    read: 'click',                   // 눌러서 한 묶음씩 (유저 2026-12-23)
    figPct: 90,                      // 평소 90% — 다가오는 표정에서 100%까지 커진다. 꽉 채워 세우면 커질 때 잘린다 (유저 2026-12-23)
    statusPct: 52, buttonsPct: 10,   // 상태창은 내용만큼만 서고 여기까지 자란다 — 1920×950에서 탭 한 장이 스크롤 없이
    actions: ['pair_go', 'sleep'], css: SKIN.VN, names: Object.fromEntries(people.map((p) => [p.key, p.name])),
    bg: {
      pattern: 'bg.{place}.{time}.{weather}', placeVar: 'location', places: { ...LOCATION_BG, ...Object.fromEntries(TOWN.LIST.map((p) => [p.name, TOWN.bgWord(p)])), ...STAR_FEST },
      fallback: { time: ['day'], weather: ['clear'] },   // 마을 그림은 맑은 날부터 차례로 만드는 중 — 없으면 맑은 그림, 그것도 없으면 낮
      times: [
        { word: 'night', when: 'day_id == "eclipse" and hour >= 9 and hour < 17 and vy_on == ""' },   // 대일식 — 한낮이 밤이 된다
        // 새벽 그림은 숙소 맑은 날 한 장뿐 — 날마다 07:00에 깨므로 7시대까지 쓴다. 비·눈 오는 아침은 날씨가 보이는 그림으로
        { word: 'dawn', when: 'location == "숙소" and hour >= 5 and hour < 8 and (weather == "맑음" or weather == "흐림")' },
        { word: 'day', when: 'hour >= 6 and hour < 17' },
        { word: 'evening', when: 'hour >= 17 and hour < 20' },
        { word: 'night', when: 'true' },
      ],
      weatherVar: 'weather', weather: WEATHER_BG,
    },
    // 무대의 움직임 (유저 2026-12-23) — 숨쉬기 · 등장 · 배경 흐르기 · 날씨
    fx: {
      breathe: true, enter: true, drift: true, power: 1, indoor: INDOOR,
      sky: [{ fx: 'storm', when: 'storm_on and weather == "비"' }, { fx: 'blizzard', when: 'snow_on and weather == "눈"' }, { fx: 'rain', when: 'weather == "비"' }, { fx: 'snow', when: 'weather == "눈"' }, { fx: 'heat', when: 'temp_band == "폭염" and weather == "맑음" and hour >= 9 and hour < 18' }],
      mood: MOOD, sound: SOUND,
    },
    guide: START.guide,   // 게임 방법 — guide.js
    bgm: tunes(people, pics, ACTS.map((A) => [A.tail, A.job(PRODUCE.flatMap(([, vals]) => vals))])),
  };
  return S;
}

module.exports = { buildSchema, T, CROPS, LARDER, PLOTS, DISHES, PLAIN, EMPTY, MARKETS, MARKETS_BY, GOODS, JOBS, REST_DAYS, SKILL, MIX, ITEMS, BOOK, BILLS, LOCATION_BG, STAR_BG, WEATHER_BG, INDOOR, ZONES, TRIPS };
