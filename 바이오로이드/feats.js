'use strict';
// 🏅 업적 — 명판 목록 · 필요한 셈 · 등급 보상. schema.js가 부른다. 설계: docs/design-업적.md, 모양: 시안/업적-시안.html
// 더하려면 LIST에 한 줄 → tycoon-vars.js의 FEAT_PROBE(그 업적을 이루는 상태)에 한 줄. id는 이룬 기록의 열쇠라 바꾸지 말 것.
//   · 이뤘는지는 하루 마감 · 액션 · 응답이 끝난 자리의 값으로만 본다. 한순간 지나가는 일은 셈 변수(VARS)를 둔다.
//   · 동 = 처음 해 본 일, 은 = 꾸준히, 금 = 한 판의 큰 고비, 사파이어 = 끝에 닿는 셋. 금부터 화면을 덮고 식구들도 알아챈다. 돈은 안 준다(유저 2026-12-26).
//   · 묶음 「난이도」의 열넷은 그 난이도에서만 이룬다(modes). 기한과 문턱을 어떻게 쟀는지는 docs/design-업적.md §6. 기한은 지금 빚(start.debt)으로 시작한 판만 — 3만으로 하던 판에는 너무 쉽다.
const T = require('./numbers');
const { YEAR } = require('./days'), { MADE } = require('./craft');
const MOOD = { gold: 5, top: 10 }, BIG_WEEK = 3000, CALM = 28, MEALS = 30, SNACKS = 20;
const TRIPS_N = 10, SMILE = 90, RENTS = 26, CLEAN = 60, UP_WEEK = 2000, WINTER = 90, WEEKS = { 보통: 52, 하드코어: 78, 지옥: 104 };
const FESTS = YEAR.filter((d) => d.kind === 'festival').map((d) => d.id), HITS = { spoil: '상한 재고', pipe: '터진 배관', flu: '몸살', rumor: '헛소문' };   // HITS — events.js의 hell_*가 hit()으로 적는다
const NUM = { 5: '다섯', 6: '여섯', 7: '일곱', 8: '여덟', 9: '아홉', 10: '열' };
const int = (id, label, max) => ({ id, label, type: 'int', init: 0, min: 0, max, quiet: true }), yes = (id, label) => ({ id, label, type: 'bool', init: false, quiet: true });

const VARS = [int('calm_days', '아무도 안 쓰러진 날', 9999), int('dish_days', '집밥을 먹은 날', 9999), int('cast_best', '가장 큰 방송 후원', 9999), int('relief_used', '구제 대출을 받은 횟수', 99),
  int('trip_days', '나들이한 날', 9999), int('fine_days', '불량이 안 난 날', 9999), int('rent_run', '내리 이자를 낸 주', 9999), int('up_sold', '이번 주 오른 품목 판매', 9999999), int('up_best', '오른 품목을 가장 많이 판 주', 9999999),
  ...FESTS.map((id) => yes(`saw_${id}`, `가 본 축제 ${YEAR.find((d) => d.id === id).label}`)), ...Object.entries(HITS).map(([k, label]) => yes(`hit_${k}`, `겪은 일 ${label}`))];
/** 지옥의 나쁜 일을 겪었다고 적는다 — events.js */
const hit = (k) => { if (!HITS[k]) throw new Error(`모르는 나쁜 일: ${k}`); return { set: `hit_${k}`, expr: 'true' }; };
/** 값이 오른 품목을 판 돈 — 파는 단추와 사건이 재고를 비우기 전에 넣는다. adj 그 품목의 오르내림, cr 판 값(보너스 말고) */
const upSale = (adj, cr) => [{ set: 'up_sold', expr: `up_sold + ((${adj}) > 0 ? ${cr} : 0)` }, { set: 'up_best', expr: 'max(up_best, up_sold)' }];

/** @param h { planet { most, opened, core } 행성 시장의 셈(planet.js), voyage { trips, stamps, all, fests, signs } 여행과 축제의 셈(voyage.js), people, goods: [{ v }], upg: [{ id, max }], zones: [{ v, top }], trips: [{ been, name }], skillTop(끝 등급의 번호) } */
function buildFeats({ planet, voyage, people, goods, upg, zones, trips, skillTop }) {
  // 식구가 계속 늘어도(인물/) 업적은 여덟에서 멈춘다 — 새 사람이 들어올 때마다 이루기 어려워지지 않게 (유저 2026-12-26 「꾸준히 추가는 될거라서」)
  const FULL = Math.min(8, people.length);
  const Q = JSON.stringify, any = (f) => people.map((p) => `(${p.id}_in and ${f(p)})`).join(' or '), sum = (l) => l.join(' + '), most = (l) => (l.length > 1 ? `max(${l.join(', ')})` : l[0]), all = NUM[FULL] || String(FULL);
  const cr = (n) => `${n.toLocaleString('en-US')}cr`, DEBT = T.start.debt, soon = (w) => `debt == 0 and debt_from >= ${DEBT} and week <= ${w}`, only = (m, x) => ({ ...x, modes: [m] });
  const LIST = [
    ['정제소', 'bronze', 'first_sale', '🚚', '첫 출하', '만든 것을 처음 내다 팔았다', { when: 'wk_sell > 0' }],
    ['정제소', 'bronze', 'first_order', '📦', '약속을 지켰다', '납품 주문을 처음 다 채웠다', { when: 'order_good != "없음" and order_left == 0 and fame > 0' }],
    ['정제소', 'silver', 'best_grade', '✨', '특급', '특급이 처음 나왔다', { when: any((p) => `${p.id}_res == "특급"`) }],
    ['정제소', 'bronze', 'full_store', '🏚️', '꽉 찬 창고', '창고 한 칸을 끝까지 채웠다', { when: goods.map((g) => `${g.v} >= ${g.v}_cap`).join(' or ') }],
    ['정제소', 'silver', 'big_week', '💼', '큰손', `한 주에 ${BIG_WEEK.toLocaleString('en-US')}cr어치를 팔았다`, { have: 'wk_sell + wk_craft', need: String(BIG_WEEK) }],
    ['정제소', 'silver', 'rank_union', '📜', T.fame.names[2], `정제소 등급이 ${T.fame.names[2]}이 됐다`, { have: 'fame', need: String(T.fame.at[2]) }],
    ['정제소', 'gold', 'rank_core', '🏛️', '코어까지 간 이름', `정제소 등급이 ${T.fame.names[4]}가 됐다`, { have: 'fame', need: String(T.fame.at[4]) }],
    // 가공실 (rev 41) — craft.js
    ['정제소', 'bronze', 'first_craft', '🧀', '첫 가공품', '가공통에서 첫 물건을 꺼냈다', { when: 'craft_n >= 1' }],
    ['정제소', 'silver', 'all_craft', '🏺', `${NUM[MADE.length] || MADE.length} 가지 솜씨`, `가공품 ${NUM[MADE.length] || MADE.length} 가지를 모두 만들어 봤다`, { have: sum(MADE.map((m) => `(${m.v}_ok ? 1 : 0)`)), need: String(MADE.length) }],
    ['정제소', 'silver', 'one_max', '🔧', '설비의 끝', '시설 하나를 끝 단계까지 올렸다', { when: upg.map((u) => `${u.id} >= ${u.max}`).join(' or ') }],
    ['정제소', 'gold', 'all_max', '🏭', '새 공장', '시설을 모두 끝 단계까지 올렸다', { have: sum(upg.map((u) => u.id)), need: String(upg.reduce((n, u) => n + u.max, 0)) }],
    ['정제소', 'silver', 'half_debt', '⚖️', '절반', '빚을 절반으로 줄였다', { have: 'max(0, debt_from - debt)', need: 'debt_from / 2' }],
    ['정제소', 'top', 'debt_free', '🔑', '우리 공장', '빚을 다 갚았다', { have: 'max(0, debt_from - debt)', need: 'debt_from', tell: '정제소에 딸려 있던 빚을 마지막 한 푼까지 다 갚았다. 이제 여기는 온전히 우리 공장이다' }],
    // 행성 시장 (rev 50) — planet.js. 완납 뒤의 2부
    ['정제소', 'silver', 'planet_first', '🪐', '별 너머의 단골', `한 지역에서 점유율 ${T.planet.open}%를 채웠다`, { have: planet.most, need: String(T.planet.open) }],
    ['정제소', 'gold', 'planet_five', '🛰️', `${NUM[5]} 곳의 간판`, `${NUM[5]} 지역 모두에서 점유율 ${T.planet.open}%를 채웠다`, { have: planet.opened, need: '5', tell: '정제소의 물건이 벨드라에서 코어 월드까지 다섯 지역 어디서나 팔리게 됐다' }],
    ['정제소', 'gold', 'planet_core', '🏙️', '맞은편 가게', `코어 월드에서 점유율 ${T.planet.step * 3}%를 채웠다`, { have: planet.core, need: String(T.planet.step * 3), tell: '코어 월드에서 정제소의 물건을 찾는 손님이 맞은편의 큰 회사보다 많아졌다' }],
    // 행성 여행 (rev 51) — voyage.js. 그곳의 첫 장면이 끝난 뒤에 이룬다
    ['정제소', 'bronze', 'voyage_first', '🚀', '첫 뱃고동', '다른 지역으로 여행을 떠났다', { when: `${voyage.trips} >= 1 and not vy_new` }],
    ['정제소', 'gold', 'voyage_five', '🎫', `도장 ${NUM[voyage.all]} 개`, `${NUM[voyage.all]} 지역에 모두 다녀왔다`, { have: voyage.stamps, need: String(voyage.all), tell: '매니저가 벨드라에서 코어 월드까지 다섯 지역을 모두 직접 다녀왔다. 여행 수첩에 도장이 다 찼다' }],
    // 행성 축제 (rev 54)
    ['정제소', 'bronze', 'fest_first', '🏮', '먼 곳의 축제', '다른 지역의 축제에 다녀왔다', { when: `${voyage.fests} >= 1 and not vy_new` }],
    ['정제소', 'top', 'fest_five', '🌠', '일주', `${NUM[voyage.all]} 지역의 축제를 모두 보았다`, { have: voyage.fests, need: String(voyage.all), tell: '매니저가 다섯 지역의 축제를 모두 보고 왔다. 벨드라의 들판에서 코어 월드의 박람회까지, 항로를 한 바퀴 돈 셈이다' }],
    ['정제소', 'silver', 'sign_first', '🪧', '우리 간판', '행성 축제의 제일 큰 간판을 걸었다', { when: `${voyage.signs} >= 1` }],
    ['정제소', 'gold', 'sign_five', '🎆', `${NUM[voyage.all]} 하늘의 간판`, `${NUM[voyage.all]} 축제에 모두 정제소의 간판을 걸어 봤다`, { have: voyage.signs, need: String(voyage.all), tell: '벨드라에서 코어 월드까지, 다섯 축제의 제일 큰 간판을 정제소가 모두 한 번씩 걸었다' }],

    ['식구', 'bronze', 'two', '🧬', '둘이 되었다', '배양조에서 두 번째 식구가 깨어났다', { when: 'joined >= 2' }],
    ['식구', 'silver', 'four', '🏠', '북적이는 숙소', '식구가 넷이 됐다', { have: 'joined', need: '4' }],
    ['식구', 'gold', 'everyone', '🛏️', '방마다 불빛', `식구가 ${all}이 됐다`, { have: 'joined', need: String(FULL), tell: `배양조에서 또 한 사람이 깨어나 식구가 ${all}이 됐다. 방마다 불이 켜졌다` }],
    // 인연 (v1.67.0) — 전에는 친밀도 100이던 것. 이제 단계마다 0부터라 단계로 센다. 이미 이룬 채팅은 그대로 남는다
    ['식구', 'bronze', 'first_tie', '🫖', '둘만의 이야기', '한 사람과 둘만의 장면을 처음 보냈다', { when: any((p) => `${p.id}_bond >= 1`) }],
    // 데이트와 찾아오기 (v1.68.0) — date.js
    ['식구', 'bronze', 'first_date', '💐', '둘이서', '한 사람과 처음 데이트를 다녀왔다', { when: 'dates >= 1' }],
    ['식구', 'silver', 'knock', '🌙', '한밤의 노크', '밤에 누가 방문을 두드렸다', { when: 'knocks >= 1' }],
    ['식구', 'bronze', 'candle', '🎂', '촛불 하나', '생일 케이크로 식구를 축하했다', { when: 'cakes >= 1' }],
    // 같이 일하기 (rev 60) — work.js. 세기만 하고 읽는 곳이 없던 pairs
    ['식구', 'bronze', 'helper', '🤝', '거드는 손', '일하는 식구를 처음 거들었다', { when: 'pairs >= 1' }],
    // 식구 사이의 사건 (v1.70.0) — folk.js
    ['식구', 'bronze', 'peace', '🕊️', '나란히 앉은 둘', '다툰 두 사람이 화해했다', { when: 'peaces >= 1' }],
    ['식구', 'bronze', 'taster', '🍽️', '첫 숟가락', '요리 대결의 심판을 봤다', { when: 'cookoffs >= 1' }],
    ['식구', 'silver', 'umpire', '⚖️', '공정한 심판', '등급 내기를 세 번 끝까지 지켜봤다', { have: 'duels', need: '3' }],
    ['식구', 'silver', 'promise', '🤙', '손가락 걸고', '약속한 나들이를 지켰다', { when: 'pledges >= 1' }],
    ['식구', 'silver', 'close_one', '💗', '마음을 연 사람', '한 사람과 친애가 됐다', { have: most(people.map((p) => `(${p.id}_in ? ${p.id}_bond : 0)`)), need: '2' }],
    ['식구', 'gold', 'true_tie', '💞', '서로의 대답', '한 사람과 상애가 됐다', { have: most(people.map((p) => `(${p.id}_in ? ${p.id}_bond : 0)`)), need: '4', tell: '매니저와 한 사람이 서로의 마음을 확인했다. 말하지 않아도 식구들이 눈치챈다' }],
    // 서약 (rev 48) — vow.js. 건넨 그 답이 아니라 그 장면이 끝난 뒤에 이룬다(not vow_new) — 금 업적은 식구들이 알아채는 한 줄을 싣는데, 그것이 둘만의 자리에 끼어들면 안 된다
    ['식구', 'gold', 'vowed', '💍', '반지의 약속', '한 사람과 서약했다', { when: 'vow_n >= 1 and not vow_new', tell: '매니저가 한 사람에게 반지를 건네고 서약했다. 식구들이 반지를 먼저 알아보고 한마디씩 축하한다' }],
    // 송년회 (rev 49) — yearend.js. 시상의 첫 답이 끝난 자리에서 이룬다
    ['식구', 'silver', 'yearend', '🎊', '한 해의 끝', '식구들과 송년회를 치렀다', { when: 'ye_n >= 1 and not ye_new' }],
    ['식구', 'top', 'close_all', '👪', '모두의 이름', `식구 ${all}과 모두 친애가 됐다`, { have: sum(people.map((p) => `(${p.id}_in and ${p.id}_bond >= 2 ? 1 : 0)`)), need: String(FULL), tell: `식구 ${all}이 매니저에게 마음을 다 열었다` }],
    ['식구', 'gold', 'five_s', '🎖️', `${NUM[goods.length]} 개의 S`, '한 사람의 숙련도가 모두 S', { have: most(people.map((p) => `(${sum(goods.map((g) => `(${p.id}_lv_${g.v} == ${skillTop} ? 1 : 0)`))})`)), need: String(goods.length), tell: '한 사람이 정제소의 모든 일에 더 오를 데가 없는 솜씨를 갖췄다' }],
    ['식구', 'bronze', 'snacks', '🍮', '간식 담당', `간식을 챙겨 준 날이 ${SNACKS}일`, { count: any((p) => `${p.id}_treat > 0`), need: String(SNACKS) }],
    ['식구', 'silver', 'calm', '🌿', '무탈한 한 달', '네 주 동안 아무도 안 쓰러졌다', { have: 'calm_days', need: String(CALM) }],

    ['밀브룩', 'bronze', 'first_spade', '🧱', '첫 삽', '마을에 처음 투자했다', { when: `${sum(zones.map((z) => z.v))} >= 1` }],
    ['밀브룩', 'bronze', 'festival', '🎪', '축제의 밤', '밀브룩 축제에 함께 갔다', { when: 'fest' }],
    ['밀브룩', 'bronze', 'first_snow', '❄️', '첫눈', '정제소에서 첫눈을 맞았다', { when: 'snow_seen > 0' }],
    // 날씨와 마을 (rev 39) — weather.js · town.js
    ['밀브룩', 'bronze', 'dry_quilt', '☔', '마른 이불', '채비를 해 두고 장마를 다 넘겼다', { when: 'wx_ready and wx_told == 2' }],
    ['밀브룩', 'bronze', 'open_day', '🎀', '문 여는 날', '새로 연 곳에 첫 주에 놀러 갔다', { when: 'open_trips >= 1' }],
    ['밀브룩', 'silver', 'neighbor', '🧑‍🌾', '좋은 이웃', '마을에서 온 일을 열두 번 겪었다', { have: 'town_n', need: '12' }],
    ['밀브룩', 'silver', 'all_trips', '🗺️', `${NUM[trips.length] || trips.length} 곳`, '나들이할 곳을 다 가 봤다', { have: sum(trips.map((p) => `(${p.been} ? 1 : 0)`)), need: String(trips.length) }],
    ['밀브룩', 'gold', 'town_full', '🌆', '다시 켜진 마을', '네 구역을 모두 끝까지 키웠다', { have: sum(zones.map((z) => z.v)), need: String(zones.reduce((n, z) => n + z.top, 0)), tell: '밀브룩의 네 구역이 모두 되살아났다. 마을 사람들도 다 안다' }],

    ['방송', 'bronze', 'on_air', '📡', '온 에어', '첫 방송을 켰다', { when: 'cast_on' }],
    ['방송', 'bronze', 'trio', '🎙️', '다 같이', '세 사람 넘게 한 방송에 나왔다', { when: 'cast_on and cast_with == "다 같이" and joined >= 3' }],
    ['방송', 'silver', 'jackpot', '💥', '대박', '방송에 대박 후원이 왔다', { when: 'cast_best >= 60' }],
    // 구독자와 자유 방송 (rev 47) — live.js
    ['방송', 'bronze', 'subs_first', '🔔', '첫 단골들', `방송 구독자가 ${T.cast.up.at(-2)[0]}명이 됐다`, { have: 'subs', need: String(T.cast.up.at(-2)[0]) }],
    ['방송', 'silver', 'free_seen', '🎬', '깜짝 손님', '식구가 스스로 켠 방송을 보러 갔다', { when: 'cast_on and free_who != "" and cast_who == free_who' }],
    ['방송', 'gold', 'subs_top', '📺', '섹터의 얼굴', `방송 구독자가 ${T.cast.up[0][0].toLocaleString('en-US')}명이 됐다`, { have: 'subs', need: String(T.cast.up[0][0]), tell: '정제소 방송을 모르는 집이 섹터 7에 거의 없다. 장터에서도 식구들을 알아보고 인사한다' }],
    ['방송', 'gold', 'lounge', '🛋️', '시청자가 꾸민 방', '방송 목표 여덟 가지를 다 이뤘다', { have: 'cast_goal', need: '8', tell: '시청자들이 보내 준 물건으로 휴게실이 가득 찼다' }],

    ['살림', 'bronze', 'home_meal', '🍲', '첫 집밥', '직접 기른 재료로 한 끼를 차렸다', { when: 'dish_days >= 1' }],
    ['살림', 'silver', 'meals', '👩‍🍳', '집밥 서른 끼', '사료 대신 집밥을 먹은 날이 30일', { have: 'dish_days', need: String(MEALS) }],
    ['살림', 'silver', 'ratter', '🐈', '창고지기', '창고에 고양이가 산다', { when: 'cat' }],
    ['살림', 'silver', 'turkey', '🦃', '칠면조', '목장에 칠면조가 왔다', { have: 'upg_ranch', need: '3' }],
    ['살림', 'silver', 'stars', '🔭', '별 보는 밤', '천문 관측소에서 별을 보고 왔다', { when: 'went == "천문 관측소"' }],

    ['난이도', 'bronze', 'peace_trips', '🧺', '바람 쐬는 날', `나들이를 ${NUM[TRIPS_N]} 번 다녀왔다`, only('평화', { have: 'trip_days', need: String(TRIPS_N) })],
    ['난이도', 'silver', 'peace_smiles', '😊', '모두 웃는 날', `식구 다섯 이상이 모두 기분 ${SMILE} 이상`, only('평화', { when: `joined >= 5 and ${people.map((p) => `(not ${p.id}_in or ${p.id}_mood >= ${SMILE})`).join(' and ')}` })],
    ['난이도', 'gold', 'peace_fests', '🎏', '축제 개근', `한 해의 축제 ${NUM[FESTS.length]} 가지에 다 가 봤다`, only('평화', { have: sum(FESTS.map((id) => `(saw_${id} ? 1 : 0)`)), need: String(FESTS.length), tell: `밀브룩의 축제 ${NUM[FESTS.length]} 가지에 빠짐없이 다 가 봤다. 이제 마을 사람들이 정제소 식구의 얼굴을 다 안다` })],
    ['난이도', 'bronze', 'norm_first', '💵', '첫 이자', '첫 이자를 제때 냈다', only('보통', { when: 'interest_paid' })],
    ['난이도', 'silver', 'norm_credit', '🤝', '밀린 적 없음', `${RENTS}주 내리 이자를 제때 냈다`, only('보통', { have: 'rent_run', need: String(RENTS) })],
    ['난이도', 'gold', 'norm_year', '🗓️', '한 해 안에', `빚 ${cr(DEBT)}를 ${WEEKS.보통}주 안에 다 갚았다`, only('보통', { when: soon(WEEKS.보통), tell: '정제소를 맡고 한 해가 다 가기 전에 해낸 일이다' })],
    ['난이도', 'silver', 'hard_hand', '✋', '손에 밴 일', `한 사람이 한 품목에서 숙련도 ${T.skill.names[skillTop]}`, only('하드코어', { have: `floor(${most(people.flatMap((p) => goods.map((g) => `${p.id}_sk_${g.v}`)))} / 2)`, need: `${T.skill.at[skillTop]} * xp_x` })],
    ['난이도', 'silver', 'hard_clean', '🧼', '버릴 것이 없다', `${CLEAN}일 내리 불량이 안 났다`, only('하드코어', { have: 'fine_days', need: String(CLEAN) })],
    ['난이도', 'gold', 'hard_year', '🗻', '한 해 반 안에', `빚 ${cr(DEBT)}를 ${WEEKS.하드코어}주 안에 다 갚았다`, only('하드코어', { when: soon(WEEKS.하드코어), tell: '남들은 몇 해가 걸려도 못 할 거라던 일을 한 해 반 만에 해냈다' })],
    ['난이도', 'silver', 'hell_four', '🌩️', '네 가지 화', `${Object.values(HITS).join(' · ')}을 다 겪었다`, only('지옥', { have: sum(Object.keys(HITS).map((k) => `(hit_${k} ? 1 : 0)`)), need: String(Object.keys(HITS).length) })],
    ['난이도', 'silver', 'hell_market', '🎢', '뒤집힌 시세', `값이 오른 품목을 한 주에 ${cr(UP_WEEK)}어치 팔았다`, only('지옥', { have: 'up_best', need: String(UP_WEEK) })],
    ['난이도', 'silver', 'hell_winter', '🧣', '첫 겨울', '12월부터 2월까지 아무도 안 쓰러졌다', only('지옥', { when: `month == 3 and calm_days >= ${WINTER}` })],
    ['난이도', 'gold', 'hell_years', '⏳', '두 해 안에', `빚 ${cr(DEBT)}를 ${WEEKS.지옥}주 안에 다 갚았다`, only('지옥', { when: soon(WEEKS.지옥), tell: '정제소를 맡고 두 해가 다 가기 전에 해낸 일이다' })],
    ['난이도', 'top', 'hell_top', '👹', '지옥을 건넌 사람', `지옥에서 빚 ${cr(DEBT)}를 다 갚았다`, only('지옥', { have: `debt_from >= ${DEBT} ? debt_from - debt : 0`, need: String(DEBT), tell: '아무도 못 버틸 거라던 형편에서 식구들과 끝까지 살아남았다' })],

    ['숨은 것', 'bronze', 'penny', '🪙', '동전 한 닢', '소지금이 0이 됐다', { hidden: true, hint: '바닥을 봐야 보이는 것도 있다', when: 'credits == 0' }],
    ['숨은 것', 'silver', 'snow_bath', '♨️', '눈 오는 아침의 온천', '온천에 다녀온 이튿날 눈이 내렸다', { hidden: true, hint: '눈이 오는 날이 좋다고 한다', when: 'went == "온천" and weather == "눈"' }],
    ['숨은 것', 'silver', 'day_off', '🛌', '아무것도 안 하는 재주', '둘 넘는 식구가 모두 같은 날 쉬었다', { hidden: true, hint: '아무것도 안 하는 것도 재주다', when: `joined >= 2 and ${people.map((p) => `(not ${p.id}_in or ${p.id}_did == "휴식")`).join(' and ')}` }],
    ['숨은 것', 'silver', 'two_rings', '💍', '두 번째 반지', '두 사람과 서약했다', { hidden: true, hint: '반지는 하나만 팔지 않는다', when: 'vow_n >= 2 and not vow_new' }],
    ['숨은 것', 'gold', 'own_feet', '👢', '제 발로', '구제 대출 없이 빚을 다 갚았다', { hidden: true, hint: '은행의 도움은 받지 않겠다', when: 'debt == 0 and relief_owed == 0 and relief_used == 0' }],
  ];
  return {
    // 하루 마감에 얹는다 — 끼니와 쓰러짐이 다 정해진 뒤
    night: [
      { set: 'calm_days', expr: `(${any((p) => `${p.id}_down > 0`)}) ? 0 : calm_days + 1` },
      { set: 'dish_days', expr: 'dish_days + (ate != "사료" and ate != "—" ? 1 : 0)' },
      // 난이도 업적의 셈 — 어느 난이도에서나 센다. 축제 표시(fest)와 이자 납입(interest_paid)이 지워지기 전이라야 한다
      { set: 'trip_days', expr: 'trip_days + (went != "—" ? 1 : 0)' },
      { set: 'fine_days', expr: `(${any((p) => `${p.id}_res == "불량"`)}) ? 0 : fine_days + 1` },
      { set: 'rent_run', expr: 'weekday != "일" ? rent_run : (interest_paid ? rent_run + 1 : (interest > 0 ? 0 : rent_run))' },
      { set: 'up_sold', expr: 'weekday == "일" ? 0 : up_sold' },
      ...FESTS.map((id) => ({ set: `saw_${id}`, expr: `saw_${id} or (fest and day_id == ${Q(id)})` })),
    ],
    tab: { id: 'medals', label: '업적', icon: '🏅', panel: 'achievements', sub: '이룬 일을 벽에 걸어 둔다' },
    achievements: {
      on: true, small: 'plate', big: 'press', bigFrom: 'gold', tellFrom: 'gold', names: ['동', '은', '금', '사파이어'], maker: '섹터 7 정제소', stamp: '{week}주차 {weekday}요일', mode: 'difficulty',
      rewards: Object.entries(MOOD).map(([tier, n]) => ({ tier, effects: people.map((p) => ({ set: `${p.id}_mood`, expr: `${p.id}_in ? min(100, ${p.id}_mood + ${n}) : ${p.id}_mood` })) })),
      items: LIST.map(([group, tier, id, icon, name, desc, x]) => ({ id, name, desc, icon, tier, group, ...x })),
    },
  };
}

module.exports = { buildFeats, VARS, MOOD, FESTS, HITS, WEEKS, hit, upSale };
