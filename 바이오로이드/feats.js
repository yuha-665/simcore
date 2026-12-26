'use strict';
// 🏅 업적 — 명판 목록 · 필요한 셈 · 등급 보상. schema.js가 부른다. 설계: docs/design-업적.md, 모양: 시안/업적-시안.html
// 더하려면 LIST에 한 줄 → tycoon-vars.js의 FEAT_PROBE(그 업적을 이루는 상태)에 한 줄. id는 이룬 기록의 열쇠라 바꾸지 말 것.
//   · 이뤘는지는 하루 마감 · 액션 · 응답이 끝난 자리의 값으로만 본다. 한순간 지나가는 일은 셈 변수(VARS)를 둔다.
//   · 동 = 처음 해 본 일, 은 = 꾸준히, 금 = 한 판의 큰 고비, 사파이어 = 끝에 닿는 둘. 금부터 화면을 덮고 식구들도 알아챈다. 돈은 안 준다(유저 2026-12-26).
//   · 난이도별 업적은 아직 없다. 어느 난이도에서 이뤘는지는 처음부터 적히니(mode), 넣을 때는 줄 끝에 { modes: ['위험'] }을 붙이면 된다.
const T = require('./numbers');
const MOOD = { gold: 5, top: 10 }, BIG_WEEK = 3000, CALM = 28, MEALS = 30, SNACKS = 20;
const NUM = { 5: '다섯', 6: '여섯', 7: '일곱', 8: '여덟', 9: '아홉', 10: '열' };
const int = (id, label, max) => ({ id, label, type: 'int', init: 0, min: 0, max, quiet: true });

const VARS = [int('calm_days', '아무도 안 쓰러진 날', 9999), int('dish_days', '집밥을 먹은 날', 9999), int('cast_best', '가장 큰 방송 후원', 9999), int('relief_used', '구제 대출을 받은 횟수', 99)];

/** @param h { people, goods: [{ v }], upg: [{ id, max }], zones: [{ v, top }], trips: [{ been, name }], skillTop(끝 등급의 번호) } */
function buildFeats({ people, goods, upg, zones, trips, skillTop }) {
  // 식구가 계속 늘어도(인물/) 업적은 여덟에서 멈춘다 — 새 사람이 들어올 때마다 이루기 어려워지지 않게 (유저 2026-12-26 「꾸준히 추가는 될거라서」)
  const FULL = Math.min(8, people.length);
  const Q = JSON.stringify, any = (f) => people.map((p) => `(${p.id}_in and ${f(p)})`).join(' or '), sum = (l) => l.join(' + '), most = (l) => (l.length > 1 ? `max(${l.join(', ')})` : l[0]), all = NUM[FULL] || String(FULL);
  const LIST = [
    ['정제소', 'bronze', 'first_sale', '🚚', '첫 출하', '만든 것을 처음 내다 팔았다', { when: 'wk_sell > 0' }],
    ['정제소', 'bronze', 'first_order', '📦', '약속을 지켰다', '납품 주문을 처음 다 채웠다', { when: 'order_good != "없음" and order_left == 0 and fame >= 10' }],
    ['정제소', 'silver', 'best_grade', '✨', '특급', '특급이 처음 나왔다', { when: any((p) => `${p.id}_res == "특급"`) }],
    ['정제소', 'bronze', 'full_store', '🏚️', '꽉 찬 창고', '창고 한 칸을 끝까지 채웠다', { when: goods.map((g) => `${g.v} >= ${g.v}_cap`).join(' or ') }],
    ['정제소', 'silver', 'big_week', '💼', '큰손', `한 주에 ${BIG_WEEK.toLocaleString('en-US')}cr어치를 팔았다`, { have: 'wk_sell', need: String(BIG_WEEK) }],
    ['정제소', 'silver', 'rank_union', '📜', T.fame.names[2], `정제소 등급이 ${T.fame.names[2]}이 됐다`, { have: 'fame', need: String(T.fame.at[2]) }],
    ['정제소', 'gold', 'rank_core', '🏛️', '코어까지 간 이름', `정제소 등급이 ${T.fame.names[4]}가 됐다`, { have: 'fame', need: String(T.fame.at[4]) }],
    ['정제소', 'silver', 'one_max', '🔧', '설비의 끝', '시설 하나를 끝 단계까지 올렸다', { when: upg.map((u) => `${u.id} >= ${u.max}`).join(' or ') }],
    ['정제소', 'gold', 'all_max', '🏭', '새 공장', '시설을 모두 끝 단계까지 올렸다', { have: sum(upg.map((u) => u.id)), need: String(upg.reduce((n, u) => n + u.max, 0)) }],
    ['정제소', 'silver', 'half_debt', '⚖️', '절반', '빚을 절반으로 줄였다', { have: `max(0, ${T.start.debt} - debt)`, need: String(T.start.debt / 2) }],
    ['정제소', 'top', 'debt_free', '🔑', '우리 공장', '빚을 다 갚았다', { have: `max(0, ${T.start.debt} - debt)`, need: String(T.start.debt), tell: '정제소에 딸려 있던 빚을 마지막 한 푼까지 다 갚았다. 이제 여기는 온전히 우리 공장이다' }],

    ['식구', 'bronze', 'two', '🧬', '둘이 되었다', '배양조에서 두 번째 식구가 깨어났다', { when: 'joined >= 2' }],
    ['식구', 'silver', 'four', '🏠', '북적이는 숙소', '식구가 넷이 됐다', { have: 'joined', need: '4' }],
    ['식구', 'gold', 'everyone', '🛏️', '방마다 불빛', `식구가 ${all}이 됐다`, { have: 'joined', need: String(FULL), tell: `배양조에서 또 한 사람이 깨어나 식구가 ${all}이 됐다. 방마다 불이 켜졌다` }],
    ['식구', 'silver', 'close_one', '💗', '마음을 연 사람', '한 사람과 친밀도 100', { have: most(people.map((p) => `(${p.id}_in ? ${p.id}_int : 0)`)), need: '100' }],
    ['식구', 'top', 'close_all', '👪', '모두의 이름', `식구 ${all}과 친밀도 100`, { have: sum(people.map((p) => `(${p.id}_in and ${p.id}_int >= 100 ? 1 : 0)`)), need: String(FULL), tell: `식구 ${all}이 매니저에게 마음을 다 열었다` }],
    ['식구', 'gold', 'five_s', '🎖️', `${NUM[goods.length]} 개의 S`, '한 사람의 숙련도가 모두 S', { have: most(people.map((p) => `(${sum(goods.map((g) => `(${p.id}_lv_${g.v} == ${skillTop} ? 1 : 0)`))})`)), need: String(goods.length), tell: '한 사람이 정제소의 모든 일에 더 오를 데가 없는 솜씨를 갖췄다' }],
    ['식구', 'bronze', 'snacks', '🍮', '간식 담당', `간식을 챙겨 준 날이 ${SNACKS}일`, { count: any((p) => `${p.id}_treat > 0`), need: String(SNACKS) }],
    ['식구', 'silver', 'calm', '🌿', '무탈한 한 달', '네 주 동안 아무도 안 쓰러졌다', { have: 'calm_days', need: String(CALM) }],

    ['밀브룩', 'bronze', 'first_spade', '🧱', '첫 삽', '마을에 처음 투자했다', { when: `${sum(zones.map((z) => z.v))} >= 1` }],
    ['밀브룩', 'bronze', 'festival', '🎪', '축제의 밤', '밀브룩 축제에 함께 갔다', { when: 'fest' }],
    ['밀브룩', 'bronze', 'first_snow', '❄️', '첫눈', '정제소에서 첫눈을 맞았다', { when: 'snow_seen > 0' }],
    ['밀브룩', 'silver', 'all_trips', '🗺️', `${NUM[trips.length] || trips.length} 곳`, '나들이할 곳을 다 가 봤다', { have: sum(trips.map((p) => `(${p.been} ? 1 : 0)`)), need: String(trips.length) }],
    ['밀브룩', 'gold', 'town_full', '🌆', '다시 켜진 마을', '네 구역을 모두 끝까지 키웠다', { have: sum(zones.map((z) => z.v)), need: String(zones.reduce((n, z) => n + z.top, 0)), tell: '밀브룩의 네 구역이 모두 되살아났다. 마을 사람들도 다 안다' }],

    ['방송', 'bronze', 'on_air', '📡', '온 에어', '첫 방송을 켰다', { when: 'cast_on' }],
    ['방송', 'bronze', 'trio', '🎙️', '다 같이', '세 사람 넘게 한 방송에 나왔다', { when: 'cast_on and cast_with == "다 같이" and joined >= 3' }],
    ['방송', 'silver', 'jackpot', '💥', '대박', '방송에 대박 후원이 왔다', { when: 'cast_best >= 60' }],
    ['방송', 'gold', 'lounge', '🛋️', '시청자가 꾸민 방', '방송 목표 여덟 가지를 다 이뤘다', { have: 'cast_goal', need: '8', tell: '시청자들이 보내 준 물건으로 휴게실이 가득 찼다' }],

    ['살림', 'bronze', 'home_meal', '🍲', '첫 집밥', '직접 기른 재료로 한 끼를 차렸다', { when: 'dish_days >= 1' }],
    ['살림', 'silver', 'meals', '👩‍🍳', '집밥 서른 끼', '사료 대신 집밥을 먹은 날이 30일', { have: 'dish_days', need: String(MEALS) }],
    ['살림', 'silver', 'turkey', '🦃', '칠면조', '목장에 칠면조가 왔다', { have: 'upg_ranch', need: '3' }],
    ['살림', 'silver', 'stars', '🔭', '별 보는 밤', '천문 관측소에서 별을 보고 왔다', { when: 'went == "천문 관측소"' }],

    ['숨은 것', 'bronze', 'penny', '🪙', '동전 한 닢', '소지금이 0이 됐다', { hidden: true, hint: '바닥을 봐야 보이는 것도 있다', when: 'credits == 0' }],
    ['숨은 것', 'silver', 'snow_bath', '♨️', '눈 오는 아침의 온천', '온천에 다녀온 이튿날 눈이 내렸다', { hidden: true, hint: '눈이 오는 날이 좋다고 한다', when: 'went == "온천" and weather == "눈"' }],
    ['숨은 것', 'silver', 'day_off', '🛌', '아무것도 안 하는 재주', '둘 넘는 식구가 모두 같은 날 쉬었다', { hidden: true, hint: '아무것도 안 하는 것도 재주다', when: `joined >= 2 and ${people.map((p) => `(not ${p.id}_in or ${p.id}_did == "휴식")`).join(' and ')}` }],
    ['숨은 것', 'gold', 'own_feet', '👢', '제 발로', '구제 대출 없이 빚을 다 갚았다', { hidden: true, hint: '은행의 도움은 받지 않겠다', when: 'debt == 0 and relief_owed == 0 and relief_used == 0' }],
  ];
  return {
    // 하루 마감에 얹는다 — 끼니와 쓰러짐이 다 정해진 뒤
    night: [
      { set: 'calm_days', expr: `(${any((p) => `${p.id}_down > 0`)}) ? 0 : calm_days + 1` },
      { set: 'dish_days', expr: 'dish_days + (ate != "사료" and ate != "—" ? 1 : 0)' },
    ],
    tab: { id: 'medals', label: '업적', icon: '🏅', panel: 'achievements', sub: '이룬 일을 벽에 걸어 둔다' },
    achievements: {
      on: true, small: 'plate', big: 'press', bigFrom: 'gold', tellFrom: 'gold', names: ['동', '은', '금', '사파이어'], maker: '섹터 7 정제소', stamp: '{week}주차 {weekday}요일', mode: 'difficulty',
      rewards: Object.entries(MOOD).map(([tier, n]) => ({ tier, effects: people.map((p) => ({ set: `${p.id}_mood`, expr: `${p.id}_in ? min(100, ${p.id}_mood + ${n}) : ${p.id}_mood` })) })),
      items: LIST.map(([group, tier, id, icon, name, desc, x]) => ({ id, name, desc, icon, tier, group, ...x })),
    },
  };
}

module.exports = { buildFeats, VARS, MOOD };
