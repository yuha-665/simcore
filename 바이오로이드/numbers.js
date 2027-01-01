'use strict';
// 바이오로이드 타이쿤 숫자표 — 모의실험(balance-sim.js)과 봇 생성기(tycoon-vars.js)가 같이 읽는다. 여기만 고친다.
// 설계 docs/design-바이오로이드-세층-타이쿤.md. 고친 뒤: node 바이오로이드/balance-sim.js → node 바이오로이드/tycoon-vars.js

const PEOPLE = require('./people');
// 배양비 — 둘째 1,650 · 셋째 2,650. 그 뒤로는 오르는 폭이 1,200부터 한 명마다 150씩 커진다(3,850 · 5,200 · 6,700 · 8,350 · 10,150 · 12,100 · 14,200 …).
// 비율로 곱하지 않는 까닭: 다 지은 판에서 한 명이 더 벌어 오는 돈이 일곱째 920 → 아홉째 520 → 열두째 330cr로 줄어드는데, 1.25배씩이면 열두째가 24,800cr이 된다(2026-12-26 모의실험)
const growCost = (k) => (k ? 2650 + 1200 * (k - 1) + 75 * (k - 1) * (k - 2) : 1650);

// ── 짝 하나 ── 재료 하나가 생산품 하나를 올린다. 밭 · 요리 · 배양조 배합이 모두 이 표를 쓴다
const PAIR = { 콩: '우유', 계란: '꿀', 사탕무: '술', 채소: '식수', 고기: '연료' };
// ── 요리 ── 재료를 셋까지. 이름만 적는다 — 효과는 재료 수와 짝에서 나온다. 별미는 세 재료 요리마다 하나씩 저절로 생긴다
const RECIPES = [
  ['콩 스튜', '콩'], ['사탕무 조림', '사탕무'], ['채소 수프', '채소'], ['계란찜', '계란'], ['고기 구이', '고기'],
  ['달콤한 콩조림', '콩', '사탕무'], ['콩 그라탱', '콩', '채소'], ['콩 오믈렛', '콩', '계란'], ['고기 콩 스튜', '콩', '고기'], ['사탕무 파이', '사탕무', '채소'],
  ['커스터드 타르트', '사탕무', '계란'], ['사탕무 고기찜', '사탕무', '고기'], ['채소 오믈렛', '채소', '계란'], ['고기 스튜', '채소', '고기'], ['스카치 에그', '계란', '고기'],
  ['농장 정식', '콩', '사탕무', '채소'], ['시럽 팬케이크', '콩', '사탕무', '계란'], ['달콤한 칠리', '콩', '사탕무', '고기'], ['농장 비빔밥', '콩', '채소', '계란'], ['카술레', '콩', '채소', '고기'],
  ['농부의 아침', '콩', '계란', '고기'], ['사탕무 키슈', '사탕무', '채소', '계란'], ['보르시', '사탕무', '채소', '고기'], ['함박 스테이크', '사탕무', '계란', '고기'], ['보양 전골', '채소', '계란', '고기'],
];
// 요리 보너스 — up 보통 요리, big 별미, off 별미에 안 들어간 품목의 담당이 덜 만드는 양
const DISH_UP = { 우유: { up: 2, big: 4, off: 2 }, 꿀: { up: 1, big: 2, off: 1 }, 술: { up: 1, big: 2, off: 1 }, 식수: { up: 5, big: 10, off: 5 }, 연료: { up: 3, big: 6, off: 3 } };
const DISH_MOOD = [0, 0, 2, 4];           // 재료 수 → 모두 기분 +
// 한 끼에 차는 포만도 — 재료마다 더한다
const FILL = { 사료: 12, 채소: 16, 사탕무: 18, 계란: 20, 콩: 22, 고기: 28 };
const dish = (list, big) => ({
  lv: big ? 3 : list.length - 1, need: Object.fromEntries(list.map((c) => [c, 1])), fill: list.reduce((a, c) => a + FILL[c], 0), mood: DISH_MOOD[list.length], big: !!big,
  up: Object.fromEntries(Object.entries(PAIR).flatMap(([c, g]) => (list.includes(c) ? [[g, DISH_UP[g][big ? 'big' : 'up']]] : big ? [[g, -DISH_UP[g].off]] : []))),
});
const DISHES = Object.fromEntries([...RECIPES.map(([n, ...l]) => [n, dish(l)]), ...RECIPES.filter((r) => r.length === 4).map(([n, ...l]) => [`별미 ${n}`, dish(l, true)])]);

// 보통 난이도의 칸 — levels에 안 적은 것은 이 값이다
const BASE = { q: 1, cost: 1, grow: 1, order: 1, xp: 1, tired: 1, food: 1, fame: 1, town: 1, live: 1, heat: 0, pace: 8, wx: 1 };

module.exports = {
  pair: PAIR, fill: FILL,
  // 시작 — 4월 1일 일요일(준비하는 날). 한 푼도 못 벌어도 첫 달은 버틴다: 공과금 한 달 치가 평화 504 · 나머지 644cr, 사료 30포대.
  // free = 이자가 없는 일요일 수. 돈으로만 1,900cr을 주면 둘째를 4주 만에 들여 너무 빠르다 (유저와 정함 2026-12-24)
  // debt = 1억쯤(1cr ≈ 1,000원, 유저 2026-12-26 「빚 3천이라 진짜 애매하네」 → 1억). 매주 내는 이자는 그대로 두고 빚만 키웠다. debtWas = v1.65까지 시작한 판의 빚
  start: { credits: 800, debt: 100000, debtWas: 30000, condition: 70, mood: 60, feed: 30, free: 4 },
  interest: 0.002,                        // 주 이자 — 한 해 10%쯤, 처음엔 주 200cr. 실제로는 '빚이 그대로일 때의 이자 × 남은 몫'으로 센다(schema.js의 rent_full)
  // 품목 — q 기준량, best 특급 값, price [상, 보통, 하], tired 하루 컨디션, food 하루 포만도, refine 정제실 Lv0~3, swing 월 시세 폭, order 주문 수량, store 창고 Lv0~3
  goods: {
    우유: { q: 12, best: 15, price: [11, 8, 5], tired: 10, food: 25, refine: [0, 1, 2, 3], swing: 2, order: 45, store: [80, 110, 150, 200] },
    꿀: { q: 6, best: 30, price: [22, 17, 12], tired: 10, food: 22, refine: [0, 1, 1, 2], swing: 4, order: 22, store: [40, 55, 75, 100] },
    술: { q: 4, best: 42, price: [32, 24, 16], tired: 12, food: 25, refine: [0, 0, 1, 1], swing: 6, order: 15, store: [26, 36, 50, 66] },
    식수: { q: 32, best: 5, price: [4, 3, 2], tired: 10, food: 17, refine: [0, 3, 5, 8], swing: 1, order: 120, store: [215, 295, 400, 535] },
    연료: { q: 21, best: 9, price: [7, 5, 3], tired: 10, food: 28, refine: [0, 2, 3, 5], swing: 1, order: 78, store: [140, 195, 265, 350] },
  },
  // 포만도 — 먹으면 오르고(FILL) 일하면 준다(food). 그날 끼니를 먹고 난 값이 그날 양을 정한다. 0이면 굶주림 — 그때만 컨디션과 기분도 깎인다
  full: { at: [[60, 1], [30, 0.75], [0, 0.5]], start: 80, rest: 8, farm: 15, hungry: { cond: -10, mood: -5 } },
  // 숙련도 — 품목마다 만든 날(불량은 안 센다). at 등급마다 드는 날, hi 상급 확률 +, best 끝 등급에서 상급이 특급으로 바뀌는 몫(백분율), fast 소질이 맞을 때 빠르기
  skill: { names: ['F', 'E', 'D', 'C', 'B', 'A', 'S'], at: [0, 3, 9, 20, 35, 52, 70], hi: [0, 0.04, 0.08, 0.13, 0.18, 0.24, 0.30], best: 33, fast: 1.5 },
  defect: [[60, 0], [40, 0.10], [20, 0.35], [0, 0.70]],
  grade: [[80, 0.60, 0.35], [60, 0.40, 0.50], [40, 0.20, 0.55], [0, 0.05, 0.45]],   // 기분 하한, 상급, 보통
  body: { rest: 20, sunday: 10, faintDays: 3, faintRest: 15 },
  heart: { work: -4, rest: 6, care: 3, talk: 1, defect: -5, faint: -15 },   // talk = 톡방에서 그날 첫 답장을 받으면 오늘 돌봄에 더하는 값(상한은 care)
  // 기분은 밤마다 보통으로 조금 돌아간다 — 없으면 작은 보너스 하나로도 끝내 100이나 바닥에 붙는다
  calm: [[80, -3], [65, -2], [40, 0], [0, 2]],
  living: { feed: 8 },   // 사료 한 포대 값 — 요리를 안 먹은 날 한 사람이 한 포대
  // 공과금 — 날마다 쌓여 토요일 밤에 고지서가 나온다. water 한 사람 수도, power 전기, heat 연료비(보일러 Lv0~2). 난이도가 더하는 것은 levels의 heat
  // 밀리면 낼 때까지 밤마다 전력이 cut씩 떨어지고, 안 밀리면 back씩 돌아온다. 한 주를 통째로 안 내야 추워진다
  bill: { water: 4, power: 7, heat: [12, 6, 0], cut: 15, back: 15 },
  // 구제 대출 — 창고를 다 팔아도 한 주 살림을 못 살 때만. 돈이 아니라 살림으로 주고, 값에 이만큼 얹어 갚는다(이자는 없다).
  // 갚을 때까지 투자(시설 · 마을 · 배양)를 못 한다 — 안 막으면 살림값까지 투자하고 매주 빌리는 쪽이 1할 더 벌었다. 0.2로는 막아도 3~4% 앞서고 0.5부터 손해다
  // rates = 몇 번째인지에 따라 갚는 배수(끝 값에서 멈춘다). calm주 동안 안 빌리면 처음 값으로 돌아간다 — 횟수로 막으면 돌아올 길 없는 판이 다시 생긴다
  relief: { rates: [1.5, 1.75, 2], calm: 8 },
  // 이자를 두 번 내리 안 내면 — 밀린 이자와 그 주 이자에 얹는 수수료(collect.js). 없으면 안 내고 두는 것이 공짜 자동 납부가 된다 (유저 2026-12-28)
  collect: { fee: 0.1 },
  // 날씨 — 토요일 밤에 다음 월~일을 한꺼번에 굴린다. 그날 최고 기온 = 달 평균 + 그 주 치우침(±week) + 그날(±day), 비 오면 rainCool 더
  // 바이오로이드는 체내 생산으로 체온이 높다(유저 설정) — 더위에 약하고 추위는 웬만큼 버틴다. 선선한 날이 제일 편하다
  sky: {
    mean: [-6, -3, 7, 15, 21, 27, 31, 31, 25, 16, 7, -2], week: 5, day: 3, rainCool: -3, wet: 25, cloudy: 25, snowAt: 1,
    // lo 이상이면 그 이름. work · rest 그날 컨디션, farm 농장 담당은 더(땡볕 · 칼바람), water 수도비가 몇 배 더, heat 연료비 +cr
    bands: [
      { lo: 33, name: '폭염', work: -4, rest: -4, farm: -6, water: 1, heat: 0 }, { lo: 28, name: '더움', work: -2, rest: -1, farm: 0, water: 0, heat: 0 },
      { lo: 18, name: '포근함', work: 0, rest: 0, farm: 0, water: 0, heat: 0 }, { lo: 5, name: '선선함', work: 1, rest: 1, farm: 0, water: 0, heat: 0 },
      { lo: -9, name: '추움', work: 0, rest: 0, farm: 0, water: 0, heat: 5 }, { lo: -99, name: '한파', work: -3, rest: -3, farm: -3, water: 0, heat: 10 },
    ],
    shield: 1,                               // 숙소 한 단계마다 더위 · 추위로 깎이는 컨디션이 이만큼 준다
    sunFeed: 1,                              // 맑은 날 농장 담당 사료 +. 비 오는 날은 빗물을 받아 수도비가 안 든다. (비 온 주의 수확 덤은 뺐다 — 밭이 크면 재료가 남아 헛돌고 밭의 값만 깎였다)
    trip: { sun: 2, rain: 0.5, cool: 3, warm: 3, coolAt: ['호수 공원', '강변', '해변'], warmAt: ['온천'] },   // 맑으면 + · 비 오면 야외는 절반 · 더운 날 물가 · 춥거나 눈 오는 날 온천
    arrive: ['맑음', 18],                    // 4월 1일 일요일
    first: [['맑음', 19], ['맑음', 21], ['흐림', 20], ['맑음', 22], ['비', 18], ['흐림', 19], ['맑음', 20]],   // 첫 주는 정해 둔다 — 새 채팅의 시작 상태는 못 굴린다
  },
  // 날씨의 철 넷 (weather.js) — 준비하면 거의 본전, 손 놓으면 조금 손해. 손해는 난이도의 wx를 곱한다(평화 0 · 지옥 2)
  // month · dom 그 달 며칠부터 오는 첫 토요일에 뽑는다 → 아흐레 뒤 월요일 + 0~late주에 시작해 weeks주. sky 그동안의 비 · 흐림 몫(%), temp 기온 +, over 끝난 아침 모두 기분 +
  wx: {
    // soak 토요일 수확이 구획마다 −, damp 비 오는 밤 모두 기분 −, prep 채비 값(한 번에 base + 식구마다 each)
    rain: { month: 6, dom: 10, late: 2, weeks: [2, 3], sky: { wet: 70, cloudy: 20 }, temp: -2, soak: 1, damp: 3, prep: { base: 30, each: 10 }, over: 4 },
    // p 백에 몇(first 첫해) — 봄 · 늦여름 가운데 하나, 두 해에 한 번꼴. water 수도비가 이만큼 더, keep 남는 수확, price 식수 시세 +, pour 지키는 재료 하나에 드는 식수(병), truck 급수차를 부르면(cr)
    dry: { spring: { month: 4, dom: 17, p: 25 }, fall: { month: 8, dom: 12, p: 33, first: 50 }, late: 3, weeks: [2, 3], sky: { wet: 3, cloudy: 15 }, temp: 2, water: 1, keep: 0.5, price: 1, pour: 1, truck: 5, over: 4 },
    storm: { p: [12, 28], feed: 4, power: 15, prep: 15 },   // 4~10월 화~금의 비 오는 날 — 백에 몇([평소, 장마])
    // 12월 첫 토요일에 그 겨울 것을 뽑는다 — again% 로 한 번 더, gap주 뒤. heat 하루 연료비, price 연료 시세 +, cozy 갇힌 밤 모두 기분 +, dig 길을 내면 모두 컨디션 −
    snow: { month: 12, late: 5, again: 50, gap: [3, 5], temp: -8, heat: 5, price: 1, cozy: 2, dig: 8 },
  },
  // 밭 — 단계마다 구획이 하나씩 열린다(open). 구획마다 작물 하나, 토요일 밤에 구획당 grow[밭 Lv]개. plots = 구획이 열릴 때 심겨 있는 것, low = 낮은 땅이라 장마에 덜 거두는 앞 구획 수, max 재료 칸마다 쌓아 둘 수 있는 양
  //   한 주 6 → 12 → 15 → 24개. v39까지는 구획이 늘 셋이고 2 → 4 → 5 → 7개씩이었다(6 → 12 → 15 → 21) — 넓어진 것이 눈에 안 보였다(유저 2026-12-27)
  field: { plots: ['콩', '콩', '사탕무', '채소', '콩', '사탕무'], open: [3, 4, 5, 6], grow: [2, 3, 3, 4], low: 3, max: 30, start: { 콩: 4, 사탕무: 2, 채소: 0, 계란: 2, 고기: 0 } },
  // 목장 — 처음부터 암탉 몇 마리(hen = 매주 계란). 단계마다 우리가 하나씩 늘고, 우리마다 계란 · 반반 · 고기를 고른다(each개를 나눈다). feed = 새가 매주 먹는 사료(포대)
  ranch: { hen: 2, birds: ['닭', '오리', '칠면조'], pens: ['닭장', '오리 우리', '칠면조 우리'], each: 4, feed: [0, 1, 1, 2] },
  farm: { body: 5, heart: 1, food: 1, walk: 3, egg: 1, meat: 1, feed: 4 },   // 농장 담당 하루 — 볕 쬐는 가벼운 일이라 컨디션이 오른다. 구획 walk곳을 돌아가며 재료 하나씩, 계란, 목장을 지었으면 고기, 사료(포대)
  // 가공실(craft.js) — 생산품을 통에 넣어 두면 nights밤 뒤에 가공품이 된다. vats = 단계마다 통 수. 물건은 lv 만들 수 있는 단계, from · need 드는 생산품, out 나오는 수, up 든 값의 몇 배, v 변수
  //   값은 넣을 때의 등급대로 정해지고 시세를 안 탄다 — 내린 품목일수록 넣는 쪽이 이득이고, 오른 품목은 그냥 파는 것과 비슷하다. 같은 것은 한 번에 한 통만(다 비싼 것 하나로 채우지 않게)
  //   모의실험: 셋이면 주 +150cr · 다섯이면 +600cr쯤. 빚을 다 갚는 때는 한두 주(지옥은 세 주)만 당겨진다
  craft: {
    nights: 6, vats: [0, 1, 2, 3],
    goods: {
      치즈: { v: 'cheese', icon: '🧀', from: '우유', lv: 1, need: 40, out: 10, unit: '덩이', up: 1.25 }, 꿀쿠키: { v: 'hcookie', icon: '🍪', from: '꿀', lv: 1, need: 20, out: 20, unit: '상자', up: 1.25 },
      브랜디: { v: 'brandy', icon: '🍷', from: '술', lv: 1, need: 14, out: 7, unit: '병', up: 1.25 }, 탄산수: { v: 'soda', icon: '🫧', from: '식수', lv: 1, need: 110, out: 220, unit: '병', up: 1.25 },
      참숯: { v: 'charcoal', icon: '🔥', from: '연료', lv: 1, need: 66, out: 22, unit: '포대', up: 1.25 },
      버터: { v: 'butter', icon: '🧈', from: '우유', lv: 2, need: 50, out: 25, unit: '덩이', up: 1.4 }, 꿀빵: { v: 'hbread', icon: '🍞', from: '꿀', lv: 2, need: 25, out: 50, unit: '상자', up: 1.4 },
      위스키: { v: 'whisky', icon: '🥃', from: '술', lv: 2, need: 18, out: 6, unit: '병', up: 1.4 }, 음료수: { v: 'juice', icon: '🥤', from: '식수', lv: 2, need: 140, out: 280, unit: '캔', up: 1.4 },
      '로켓 연료': { v: 'rocket', icon: '🚀', from: '연료', lv: 2, need: 84, out: 12, unit: '통', up: 1.4 },
    },
  },
  // 요리 — 하루 하나, 다 같이 먹는다. need 한 사람당 재료, up 그날 그 담당의 하루 생산 ±, mood 모두 기분 +, fill 포만도 +, lv 부엌 레벨
  dishes: DISHES,
  likes: 2,                                  // 좋아하는 재료가 든 요리를 먹은 날 그 사람 기분 +
  bed: [0, 1, 2, 3],
  cost: {
    사람: PEOPLE.slice(1).map((_, k) => growCost(k)),   // 둘째부터 마지막 사람까지 — 사람 파일이 늘면 저절로 이어진다. 재료(tank.need)가 따로 든다 — 여덟 끼 값 150cr쯤을 뺐다
    숙소: [400, 800, 1400], 부엌: [300, 700, 1200], 정제실: [500, 1000, 1700], 창고: [250, 550, 1000], 밭: [300, 600, 1000], 목장: [300, 600, 1000], 보일러: [400, 800],
    배양조: [200, 400, 700], 가공실: [800, 1700, 2800], 욕실: [200, 410, 690], 휴게실: [200, 410, 690], 생산실: [200, 400, 700], 사무실: [300, 600, 1000], 차고: [180, 380, 650], 하역장: [250, 450, 700],
    자연: [250, 400, 600, 850, 1150], 휴양: [300, 450, 650, 900, 1200],
    생활: [300, 450, 650, 900, 1200], 산업교통: [350, 550, 800, 1100, 1450],
  },
  town: { 자연: [0, 10, 25, 45, 70, 100], 휴양: [0, 15, 35, 60, 90, 125], 생활: [0, 20, 45, 75, 110, 150], 산업교통: [0, 25, 55, 95, 140, 190] },
  // 구역 레벨마다 열리는 장소 (0 = 처음부터). 이름은 지도 · 장소 변수 · 배경 표가 같이 쓴다
  places: {
    자연: [['언덕 전망대'], ['호수 공원'], ['숲속 산책로'], ['강변'], ['꽃밭'], ['해변']],
    휴양: [[], ['캠핑장'], ['온천'], ['천문 관측소'], ['놀이공원'], []],
    생활: [['마을 중심가'], ['농산물 시장', '광장'], ['주택가', '식당가'], ['마을회관', '의료센터'], ['교육센터'], ['복합상가']],
    산업교통: [[], ['공동 농업단지', '물류 터미널'], ['발전 시설'], ['건설단지', '철도역'], ['연구센터'], ['소형 우주항']],
  },
  stages: { names: ['초기', '중기', '후기'], at: [0, 7, 14] },   // 구역 레벨 합 → 마을 모습
  // 나들이 — 쉬는 날 그날 쉬는 사람 모두 기분 +. 자연 · 휴양만(수익이 적은 대신). 처음 간 날은 first 더, 문 연 첫 주(투자한 일요일부터 다음 토요일까지)는 fresh 더, 휴양 Lv5(야간 개장)면 놀이공원 +night
  trip: { mood: { '언덕 전망대': 1, '호수 공원': 2, '숲속 산책로': 3, 강변: 4, 꽃밭: 5, 해변: 6, 캠핑장: 3, 온천: 5, '천문 관측소': 7, 놀이공원: 8 }, first: 4, night: 2, fresh: 3 },
  market: { up: 2, down: 2 },   // 달마다 오르는 품목 수 · 내리는 품목 수
  order: { every: 2 },
  // 정제소 명성 — 주문을 다 채우거나 상급이 나온 날 오르고, 안 내려간다. at 등급마다 드는 명성, bonus 그 등급의 주문 보너스(cr)
  // 뒤의 세 등급(rev 61) — 끝 등급이 30주에 차고 그 뒤로는 명성이 올라도 쓰이는 데가 없었다(완납 때 2,200 · 2부 세 해 뒤 13,000). 주문 보너스도 식구 열둘부터 주 벌이의 8% 아래로 묻혔다.
  //   문턱은 뒤로 갈수록 멀다(모의실험: 46주 · 71 ~ 104주 · 106 ~ 193주 — 식구 13 · 8 · 5명). far.from번째 등급부터 2부에 닿는다: off 지점과 축제 간판 값 할인(%), pull 일요일 밤 집중 지역에 더 오르는 점유율(%p)
  fame: { order: 10, fine: 1, names: ['무명', '동네 납품처', '조합 인증', '섹터 명산지', '코어 납품처', '벨드라 대표', '항로의 명가', '다섯 하늘의 이름'], at: [0, 30, 100, 220, 400, 1000, 2500, 5000], bonus: [150, 250, 400, 600, 1300, 2000, 2500, 3000],
    far: { from: 5, off: [5, 10, 15], pull: [0.5, 1, 1.5] } },
  // 🔓 차례로 열리는 앱 (unlock.js) — 새 판의 태블릿은 꼭 쓰는 것만 열고 시작한다. first · out · market = 시작한 뒤 며칠째 아침(첫 평일 · 나들이와 지도 · 첫 장터 날)
  //   town 밀브룩의 투자 제안이 오는 등급 단계 · kit 방송 세트 값(시설처럼 난이도의 cost를 탄다) · hint 방송 세트를 권하는 톡이 오는 날
  unlock: { first: 1, out: 2, market: 7, town: 1, kit: 400, hint: 14 },
  // 공장 · 날씨 · 마을의 랜덤 사건(events.js) — 한 해에 스물하나쯤. 날씨의 철(weather.js)이 여덟아홉, 사람 사건(folk)이 열다섯이라 셋을 합쳐 마흔다섯 — 찾아오기까지 합쳐도 스무 입력에 한 번 안쪽이다. 하나를 늘리면 levels의 pace로 그만큼 늦춘다(15 → 12 folk를 떼며 → 8 날씨를 떼며). weight 나올 수 있는 것끼리의 비중, rest 같은 사건이 다시 나오기까지 며칠.
  // 날씨 · 요일에 걸린 것은 weight를 크게 — 게이지 80에서 미리 뽑아 두고 터지는 날 조건이 안 맞으면 거두기 때문에 적은 값 그대로면 거의 안 나온다
  events: {
    boiler_heat: { weight: 2, rest: 18, cost: 15, power: 10 }, blackout: { weight: 2, rest: 18, power: 25 }, tank_alert: { weight: 2, rest: 18, cond: 8 },
    mice: { weight: 2, rest: 21, from: 12, food: 2, feed: 1 }, ducklings: { weight: 2, rest: 84, mood: 6 },
    sunshine: { weight: 4, rest: 14, feed: 4 }, meteors: { weight: 4, rest: 28, mood: 6 }, first_snow: { mood: 5 },
    merchant: { weight: 2, rest: 14, over: 6 }, market_day: { weight: 2, rest: 14, from: 4, over: 4 }, coop_news: { weight: 2, rest: 14 },
    train_guest: { weight: 3, rest: 14, pay: 80, cond: 6, calm: 3 }, researcher: { weight: 3, rest: 28, pay: 160, cond: 10, mood: 5, trust: 4 },
    // 🏘️ 마을에서 온 일(town.js) — 위의 것과 같은 게이지에서 나온다. 한 해에 한 종류가 한 번 나올까 말까라 rest는 연달아 안 오게만
    // peddler snack 간식 꾸러미(제값 60cr) · food 재료 꾸러미(다섯 가지 each개씩) · tea 차만 / cat feed 매주 먹이 · treat 보낼 때 기분 / bees honey 꿀 · more 토요일마다 밭 1구획에서 더(until월까지) / barrel good 특급 술 병 · laugh 식초일 때 기분 · sell 그냥 팔 때
    // craftsman off 그 주 일요일 시설 공사 하나에서 깎는 몫(max까지) / spy pay 견학료 · days일 동안 제일 값나가는 재고의 시세 −down · from 재고가 이만큼은 있어야 온다 / fishing 반은 prize / sale off 통신판매를 days일 동안 깎는 몫 / lunch need 밭 재료 → pay / sailors 술 시세 +up
    peddler: { weight: 2, rest: 60, snack: { cost: 40, items: ['초콜릿', '푸딩', '찐빵', '과자'] }, food: { cost: 30, each: 2 }, tea: 3 },
    cat: { weight: 5, rest: 28, feed: 1, treat: 2 }, bees: { weight: 3, rest: 90, honey: 4, more: 1, until: 10 }, barrel: { weight: 1, rest: 200, good: 5, laugh: 4, sell: 80 },
    craftsman: { weight: 2, rest: 60, feed: 2, off: 0.25, max: 200 }, dispute: { weight: 2, rest: 60, fame: 6, tired: 2, booze: 2, mood: 4 }, letters: { weight: 1, rest: 90, mood: 6 },
    spy: { weight: 2, rest: 90, pay: 150, days: 7, down: 1, mood: 3, from: 60 },
    fishing: { weight: 2, rest: 90, mood: 6, cond: 4, prize: 80, watch: 3 }, band: { weight: 2, rest: 60, mood: 6 }, checkup: { weight: 2, rest: 60, cond: 12 }, lecture: { weight: 2, rest: 60, pay: 60, fame: 8, cond: 5, calm: 3 },
    sale: { weight: 2, rest: 60, off: 0.3, days: 3 }, spark: { weight: 2, rest: 60 }, lunch: { weight: 2, rest: 42, need: 6, pay: 120 }, sailors: { weight: 2, rest: 60, days: 7, up: 5 },
    // 👹 지옥에만 — 넷이 합쳐 세 주에 한 번쯤(게이지가 그만큼 더 빨리 찬다, levels의 pace)
    hell_spoil: { weight: 2, rest: 21, part: 0.3, from: 60 }, hell_pipe: { weight: 2, rest: 21, cost: 20, each: 15 }, hell_flu: { weight: 2, rest: 21, cond: 12 }, hell_rumor: { weight: 2, rest: 21, mood: 10 },
  },
  // 식구 사이의 사건(folk.js) — 위와 따로 찬다. stream 하루에 차는 양과 터진 뒤 쉬는 날, gap 줄기가 달라도 띄우는 날, from 친숙이 아니어도 이만큼 친하면
  // jealous from 단계부터 · within 다른 사람과 따로 만난 지 며칠 안에 · vow 두 주 안에 나들이를 약속(지키면 int · keep, 못 지키면 broke, nag일 남으면 톡) / duel point 등급 점수(일한 날의 평균) · cost 이긴 사람의 부탁 셋의 값 / feud leave 둘이 풀게 두면 nights밤 서먹(밤마다 −night)하다가 after / lonely days일 이야기를 못 하면
  folk: {
    stream: { perDay: 7, cooldown: 3 }, gap: 2, from: 30,
    jealous: { weight: 6, rest: 21, from: 3, within: 7, hurt: 4, vow: { mood: 6, days: 14, int: 4, keep: 6, nag: 3, broke: { mood: 12, int: 3 } }, stay: { int: 2, mood: 6, other: 3 }, cold: 4 },
    duel: { weight: 7, rest: 21, point: { 특급: 100, 상급: 75, 보통: 50, 하급: 25 }, mood: 2, cond: 2, calm: 3, even: 4, win: { int: 3, mood: 8 }, later: 3, cost: [60, 30, 0] },
    feud: { weight: 4, rest: 14, hurt: 4, listen: { mood: 6, int: 1 }, pudding: { cost: 15, mood: 9 }, leave: { nights: [2, 3], night: 2, after: 14 } },
    cookoff: { weight: 5, rest: 21, food: 2, sat: 10, mood: 2, win: { int: 2, mood: 8 }, lose: 2, even: 3 },
    lonely: { weight: 5, rest: 10, days: 7, again: 3, visit: { mood: 8, int: 3 }, text: 3, pass: 4 },
    catalog: { weight: 3, rest: 21, cost: 60, mood: 8 }, nightmare: { weight: 3, rest: 10, under: 40, cond: 5, int: 2 }, gift: { weight: 2, rest: 14, int: 3 },
  },
  // 한 해의 날(days.js). holiday 휴일 하루의 컨디션 · 기분(쉬는 날과 같다. 더 주면 욕실 · 휴게실 · 차고가 값을 못 한다. 나들이 덤은 따로)과 유급 휴일 수당(등급마다 한 사람에 cr — 이야기의 맛이라 조금만. 휴일은 수당 없이도 기분이 올라 한 해로 보면 본전이다), big 큰 명절에 더, over 특근(평소만큼 만들고 수당이 없다 — 그날 밤 기분 · 헌장의 날에는 더), lead 대목 웃돈(하나에 cr)
  // fest 축제에 간 날(생산이 없다)과 안 간 날, 나머지는 그 축제만의 것. fair.at = 품평회 등수의 문턱(재고 값 ÷ 모두 상급일 때의 값, %)
  year: {
    holiday: { cond: 20, mood: 6, pay: [15, 20, 25, 30, 35, 40, 45, 50] }, big: 4, over: { mood: -8, charter: -16 },   // 모의실험: 한 해로 +4~6%(대목 주문까지), 특근은 이득이 아니다
    feast: 2,   // 대목 주문의 보너스 배수 — 축제 앞 일요일이 마감인 주문. 품목 웃돈 대신이다(유저 2026-12-26: 미리 알려 주면 모아 두는 게 정답이라 시세를 볼 이유가 없다)
    fest: { mood: 12, cond: 18, stay: 2 }, flower: { cost: 20, int: 2 }, water: 15, snow: 12, harvest: 8, wine: 10,
    fair: { need: 4, at: [102, 94, 84], prize: [700, 400, 200, 50], fame: [30, 20, 10, 3] },
    star: 2, reply: 3, year: 6, mine: 8,
    // 생일과 100일의 저녁 파티(birth.js). hour 하루 마감을 먼저 눌러도 이 시각으로 가서 파티부터. 케이크 · 저녁상 · 말로만 — star 주인공이 더 받는 것(기분 · 친밀도), all 모두 기분
    party: { hour: 19, from: 18, cake: { star: { mood: 12, int: 6 }, all: 6 }, table: { cost: 20, star: { mood: 6, int: 3 }, all: 3 }, word: 2 },
  },
  // 난이도 넷 (유저와 정함 2026-12-26 ~ 27) — 봇과 모의실험이 같이 읽는다. 안 적은 칸은 BASE(보통)와 같다. 까닭과 걸리는 주는 docs/design-바이오로이드-난이도.md §5
  // q 기본 생산량, cost 시설 · 마을 값, grow 배양비, order 주문 보너스, xp 숙련도에 드는 날, tired · food 일한 날 컨디션 · 포만도, interest 주 이자(배열이면 식구 하나 · 둘부터 — 지옥에서 혼자일 때도 다 받으면 대화도 주문도 안 챙기는 판이 영영 못 빠져나온다. 유저 2026-12-27: 다른 벌이 많으니 이자로는 더 안 조인다), swing 시세 폭, down 내리는 품목 수, heat 하루 연료비, fame 명성, town 마을 수입, weekly 시세가 일요일 아침마다, bad 한 주에 나쁜 사건(모의실험. 봇은 events의 hell_*), pace 하루에 차는 사건 게이지, wx 날씨의 철이 주는 손해의 배수, live 방송 후원
  levels: {
    평화: { cost: 0.8, grow: 0.8, tired: 0.7, food: 0.7, interest: 0, heat: -5, down: 1, wx: 0, pace: 7, defect: [[50, 0], [30, 0.05], [10, 0.20], [0, 0.40]] },
    보통: {},
    하드코어: { q: 0.9, cost: 1.5, grow: 1.5, order: 0.8, xp: 2, tired: 1.1, food: 1.1 },
    지옥: { q: 0.9, cost: 2, grow: 2, order: 0.8, xp: 2, tired: 1.1, food: 1.1, interest: [0.0012, 0.002], wx: 2, pace: 13, swing: { 우유: 3, 꿀: 6, 술: 9, 연료: 2 }, fame: 0.7, town: 0.8, live: 0.5, weekly: true, bad: 0.35, grade: [[80, 0.50, 0.40], [60, 0.30, 0.52], [40, 0.12, 0.53], [0, 0.02, 0.35]] },
  },
  // 시설 더하기 — 단계 0~3. bath 일한 날 밤 기분, lounge 대화한 날 기분, garage 나들이 기분, made 생산실이 올리는 상급 확률, office 주문 보너스 cr, dock 사료 한 포대 값
  bath: [0, 1, 2, 3], lounge: [0, 1, 2, 3], garage: [0, 2, 3, 4], made: [0, 0.03, 0.06, 0.10], office: [0, 50, 100, 160], dock: [8, 6, 4, 3],
  // 인연 — 단계마다 top까지 채운다. day 대화로 하루에 오르는 한도, snack · goods 좋아하는 간식 · 용품을 건넸을 때, bday 그 사람을 축하하는 날 건네면 더(좋아하는 것은 두 배), first 단계마다 먼저 오는 톡 몇 배, gap 톡이 오간 뒤 쉬는 입력 수
  bond: { top: 100, day: 5, snack: 1, goods: 3, bday: 5, first: [1, 2, 2.5, 3, 3], gap: 5 },
  // 데이트(date.js) — from 단계부터(2 친애). int 친밀도(love 그 사람이 가 보고 싶어 하는 곳이면 더), mood 그날 밤 기분(다 같이 가는 나들이의 덤과 견줘 큰 쪽만), rain 비 오는 날 야외는 이만큼만, until 이 시각 전에 나선다, cost 둘이 쓰는 돈(1cr = 요즘 돈 1,000원)
  date: { from: 2, int: 5, mood: 8, love: { int: 3, mood: 4 }, rain: 0.5, until: 20,
    cost: { '언덕 전망대': 0, '호수 공원': 0, '숲속 산책로': 0, 강변: 0, 꽃밭: 20, 해변: 0, 캠핑장: 15, 온천: 24, '천문 관측소': 10, 놀이공원: 70, '마을 중심가': 20, 식당가: 50, 광장: 10, 복합상가: 40, '발전 시설': 0 } },
  // 같이 일하기(work.js) — 하루 한 사람. from 시에 시작하고 until 시 전에 나선다. hi 그날 밤 그 사람의 상급 확률(%p), feed 농장 담당이면 사료, subs 홍보 담당이면 구독자
  together: { from: 9, until: 17, hi: 5, feed: 1, subs: 4 },
  // 물려받은 정제소(story.js) — 막이 열리는 날(4월 1일부터 며칠). key 4월 14일 · tab 5월 7일(첫 이자 이튿날, 이자를 못 내면 tabLate) · bram 6월 1일(이름이 안 알려지면 bramLate) · unsold 8월 1일. gap 막 사이 적어도 며칠, letter 마지막 막에서 편지까지
  story: { key: 13, tab: 36, tabLate: 56, bram: 61, bramLate: 105, unsold: 122, gap: 14, letter: 4 },
  // 찾아오기(date.js) — 밤마다 다음 날 몫을 한 번 굴린다(백에 몇). dayFrom 낮은 친숙부터, nightFrom 밤은 연모부터(hour시에 방문을 두드린다), mornFrom 상애면 아침도 같이. int · mood 낮 · 밤에 오르는 친밀도와 기분
  // 하루에 여섯 입력쯤이면 낮은 예순 입력, 밤은 일흔다섯 입력에 한 번 — 일주일에 하나인 사건과 합쳐도 스무 입력에 한 번이 안 된다(유저 기준)
  visit: { day: 10, night: 8, dayFrom: 1, nightFrom: 3, mornFrom: 4, hour: 22, int: [2, 3], mood: [3, 5] },
  // 서약(vow.js) — 상애(끝 단계)를 다시 가득 채운 사람에게 반지를 건넨다. ring 반지 값(세일을 안 탄다) · keep 보관 한도, mood 건넨 그 자리에서 그 사람 기분, hi 서약한 사람이 만드는 날의 상급 확률(%p), day 서약 100일과 기념일 밤 그 사람 기분
  // 값은 중반의 한 주 순수익(1,300cr쯤)보다 조금 크다 — 원금을 한 주 미루고 사는 물건이다. 상급 +4%p는 그 사람의 하루 벌이로 2.5~3%(우유 담당이면 하루 3cr쯤)라 본전은 여섯 해가 넘는다. 벌려고 사는 것이 아니다
  vow: { ring: 1500, keep: 2, mood: 15, hi: 4, day: 6 },
  // 송년회(yearend.js) — 12월 31일 저녁의 시상. hour 하루 마감을 먼저 눌러도 이 시각으로 가서 송년회부터, from 이 시각부터 저절로 열린다. by 품목끼리 견주는 법('days' 하루 기준량으로 나눈 며칠 치 · 'count' 개수 그대로 — 식수가 늘 이긴다)
  // all 온 식구 모두(기분 · 포만도 · 친밀도), prize 1 · 2 · 3등상을 받은 사람이 더, joke 농담 상을 받은 사람의 기분(아무도 안 쓰러진 해에는 모두). 상품은 없다(유저 2026-12-29)
  yearend: { hour: 19, from: 18, by: 'days', all: { mood: 8, sat: 20, int: 2 }, prize: { mood: [10, 7, 5], int: [4, 3, 2] }, joke: { mood: 4 } },
  // 행성 시장(planet.js) — 완납 뒤의 2부. 점유율은 %. wait 빚을 다 갚고 며칠 뒤에 여나, step 지점 한 단계가 여는 점유율이자 목표의 간격, open 앞 지역이 이만큼이면 다음 지역이 열린다
  // gain [그 주 출하값에서 그 지역이 찾는 품목의 몫, 오르는 %p] — 첫 줄은 넘을 때, 나머지는 이상일 때. focus 집중 지역은 몇 배, promo 판촉 [한 주에 cr, 집중 지역에 더 오르는 %p], rival 경쟁 회사의 할인(every 주에 한 번꼴, down %p. 채운 목표 아래로는 안 내려간다)
  // regions의 cost 지점 1 · 2 · 3단계, pay 목표마다 매주 cr. 난이도를 안 탄다 — 난이도는 버는 돈에서 이미 드러난다. 본전은 여섯 해가 넘는다: 벌려고 사는 것이 아니라 완납 뒤의 돈 쓸 데다(유저 2026-12-29)
  planet: { wait: 14, step: 20, open: 20, gain: [[0.5, 2], [0.25, 1.5], [0, 1]], focus: 2, promo: { 없음: [0, 0], 보통: [1000, 1], 크게: [3000, 2] }, rival: { every: 5, down: 2 },
    regions: {
      veldra: { cost: [5000, 10000, 18000], pay: [40, 90, 150] }, ring: { cost: [8000, 16000, 28000], pay: [60, 130, 210] }, torva: { cost: [8000, 16000, 28000], pay: [60, 130, 210] },
      linea: { cost: [14000, 28000, 48000], pay: [80, 170, 270] }, core: { cost: [25000, 50000, 90000], pay: [110, 230, 380] },
    } },
  // 행성 여행(voyage.js) — fare 한 사람 왕복(매니저까지 사람 수대로), until 이 시각 전에 나선다, arrive 닿는 시각, night 그곳의 밤, home 먼저 돌아온 시각. two 한 사람 · few 둘에서 upto명까지(여기까지는 그곳의 밤을 보낸다) · all 그보다 많이 데려갔을 때 간 사람의 그날 밤 기분과 친밀도, first 처음 가는 곳이면 기분 더
  // 여덟 식구가 다 같이 가면 4,500 ~ 63,000cr — 지점을 다 산 뒤에도 되풀이해 쓰는 데다. 오르는 것은 데이트보다 조금 크고 한 주에 한 번이라, 돈으로 마음을 다 채우지는 못한다
  // port 밀브룩에 소형 우주항(산업 · 교통 5단계)이 서 있으면 뱃삯이 이만큼(%) 싸다 — 이웃 섹터까지 나가는 길이 준다. 마을에 넣은 돈이 2부에서 돌아오는 자리다(rev 60)
  voyage: { until: 12, arrive: 13, night: 22, home: 19, two: { mood: 12, int: 6 }, few: { mood: 11, int: 4, upto: 3 }, all: { mood: 10, int: 2 }, first: 4, fare: { veldra: 500, ring: 1500, torva: 2000, linea: 3500, core: 7000 }, port: 20,
    // 행성 축제 — days 며칠 동안, soon 며칠 앞에 알리고 간판 자리를 내놓는다, mood 축제에 간 날 기분 더. sign 축제의 큰 간판 값, up 한 번 걸 때마다 그곳의 다음 값이 이만큼 곱절(상대도 값을 올린다), share 간판을 건 주 일요일 밤에 오르는 점유율(%p, 지점의 상한 안에서)
    // 간판 다섯이면 115,000cr — 지점(392,000)을 다 산 뒤에도 해마다 남는 하나뿐인 큰 쓸 데다. 돈은 안 돌아온다
    fest: { days: 14, soon: 7, mood: 4, sign: { veldra: 10000, ring: 15000, torva: 15000, linea: 25000, core: 50000 }, up: 1.25, share: 3 } },
  // 배양조 — 사람 → 배합 → 투입. nights 걸리는 밤(배양 · 재조정은 배양조 단계마다), need 재료 수, cold 전력이 이 아래인 밤은 안 센다(Lv1부터는 센다)
  // 배합마다 소질이 붙는 품목 — 그 품목의 숙련도가 skill.fast배로 쌓인다. 이름 셋은 처음부터 쓰던 것(하던 판이 이어진다)
  tank: {
    grow: 14, tune: [4, 4, 3, 3], need: { grow: [8, 8, 8, 5], tune: [6, 6, 6, 4] }, cold: 40,
    mix: { 단백: '콩', 난황: '계란', 당분: '사탕무', 수분: '채소', 열량: '고기' },
  },
  // 홍보와 구독자(live.js) — gain 홍보 담당이 하루에 늘리는 구독자(그날 기분), tired · food 하루 컨디션 · 포만, up 구독자 → 파는 값 덤(%), fade 일요일 밤마다 줄어드는 몫, fun 직접 본 방송의 반응 1점마다 구독자(하루 3점까지), fine 이 기분부터 명성 +1, view 구독자 하나마다 시청자
  // fans 방송한 날이 쌓이면 붙는 단골 팬 — 그 사람이 홍보한 날 구독자 더. free 자유 방송(한 주에 하루) — from 기분부터, 안 봐도 구독자 · 그 사람 기분
  // 모의실험(balance-sim 11번): 혼자면 큰 손해, 셋이면 본전, 넷이면 네 주에 한 주, 여섯에서 열까지는 격주, 열하나부터는 한 사람이 늘 맡는 쪽이 낫다(live.js의 앱 글이 이대로 권한다). 다 해도 벌이 +10% 안, 빚을 다 갚는 때는 네 주 안쪽으로만 당겨진다
  cast: { gain: [[80, 30], [60, 24], [40, 16], [0, 8]], tired: 6, food: 15, up: [[1600, 18], [800, 14], [400, 10], [200, 6], [80, 3], [0, 0]], fade: 0.05, fun: 3, fine: 80, view: 0.1, fans: [[60, 6], [30, 4], [10, 2], [0, 0]], free: { from: 60, subs: 2, mood: 2 } },
  // 통신판매 — 아무 날이나 주문하면 다음 날 아침에 온다. cost 값, mood 기분, cond 컨디션, fill 포만도, all 식구 모두, cool 더운 날 · warm 추운 날 기분 더
  paper: { fee: 5, free: 4 },   // 주간 신문(paper.js) — 한 주 구독료(커피 한 잔 값) · 처음에 그냥 오는 주
  // 개인 의뢰 — 정기 주문과 별개로 한 번에 한 건. 수량 상한은 품목별 정기 주문 한 회분.
  side: { start: 7, gap: 7, days: 3, jobs: {
    술: { buyer: '브램 머서', title: '마을 술집에 보낼 술', qty: 8 },
    우유: { buyer: '밀브룩 제과점', title: '주말에 구울 크림빵', qty: 12 },
    꿀: { buyer: '외지 수집가', title: '밀브룩의 햇꿀', qty: 6 },
    식수: { buyer: '밀브룩 진료소', title: '진료소 식수 비축', qty: 30 },
    연료: { buyer: '마을 정비소', title: '작업장 난로에 쓸 연료', qty: 20 },
  } },
  games: {
    chance: 60, cond: [2, 2, 3, 3], mood: [4, 5, 5, 6],   // 휴게실 기본 → 3단계, 한 판에 참여한 사람마다
    play: { stand: 0.55, table: 4 },   // 놀이판(rev 67) — 대타의 솜씨(0~1, 보통보다 조금 위) · 도둑잡기와 포커에 앉는 사람 수(모자라면 쉬는 식구가 낀다)
    items: [
      { v: 'cards', name: '트럼프', icon: '🃏', level: 0, cost: 30 },
      { v: 'chess', name: '체스·오목 세트', icon: '♟️', level: 0, cost: 50 },
      { v: 'board', name: '보드게임', icon: '🎲', level: 1, cost: 120 },
      { v: 'darts', name: '다트판', icon: '🎯', level: 1, cost: 150 },
      { v: 'console', name: '2인용 게임기', icon: '🎮', level: 2, cost: 350 },
      { v: 'karaoke', name: '노래방 기기', icon: '🎤', level: 2, cost: 500 },
      { v: 'pool', name: '당구대', icon: '🎱', level: 3, cost: 800 },
      { v: 'vr', name: 'VR 헤드셋', icon: '🥽', level: 3, cost: 1200 },
    ],
  },
  shop: {
    keep: 9,                                 // 물건마다 보관 한도
    cake: { v: 'bcake', icon: '🎂', name: '생일 케이크', cost: 60, keep: 2 },   // 파티에서 촛불을 켜는 것. 생일이나 100일이 이레 안일 때만 판다
    like: { 간식: { mood: 3 }, 용품: { cond: 5 } },   // 좋아하는 것이면 더
    // 간식 — 한 사람이 하루에 하나. 용품 — 한 사람이 한 주에 하나(날마다 되면 하루도 안 쉬고 물건으로 때우는 게 정답이 된다)
    간식: {
      젤리: { v: 'jelly', icon: '🍬', cost: 6, mood: 2, fill: 5 }, 과자: { v: 'cookie', icon: '🍪', cost: 10, mood: 3, fill: 5 }, 푸딩: { v: 'pudding', icon: '🍮', cost: 15, mood: 4, fill: 5 },
      찐빵: { v: 'bun', icon: '🥟', cost: 15, mood: 3, fill: 15, warm: 3 }, 아이스크림: { v: 'icecream', icon: '🍨', cost: 15, mood: 3, fill: 5, cool: 4 },
      초콜릿: { v: 'choco', icon: '🍫', cost: 20, mood: 5, fill: 5 }, 케이크: { v: 'cake', icon: '🍰', cost: 40, mood: 4, fill: 5, all: true },
    },
    용품: {
      성인잡지: { v: 'magazine', icon: '📕', cost: 25, cond: 8 }, '성인 비디오': { v: 'video', icon: '📼', cost: 30, cond: 7, mood: 3 }, '거품 입욕제': { v: 'bathbomb', icon: '🫧', cost: 30, cond: 10 },
      '아로마 캔들': { v: 'candle', icon: '🕯️', cost: 35, cond: 4, mood: 8 }, '마사지 젤': { v: 'gel', icon: '🧴', cost: 35, cond: 12 }, '1회용 용품': { v: 'toy', icon: '💗', cost: 50, cond: 12, mood: 4 },
      '커플 세트': { v: 'couple', icon: '🎀', cost: 80, cond: 16, mood: 8 },
    },
  },
};
const T = module.exports;
/** 난이도 이름 → 다 채운 칸. 봇(schema.js)과 모의실험이 같은 것을 읽는다 */
T.level = (name) => ({ ...BASE, interest: T.interest, grade: T.grade, defect: T.defect, up: T.market.up, down: T.market.down, bad: 0, ...T.levels[name] });
/** 난이도를 곱한 값 — 10cr 단위 */
T.priced = (x, k) => Math.round(x * k / 10) * 10;
