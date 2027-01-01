'use strict';
// 🛒 통신판매 — 간식 일곱 · 용품 일곱 · 사료. 사면 다음 날 아침에 오고, [건네기]로 쓴다. schema.js가 부른다. 물건과 값은 numbers.js의 shop.
// 설계: docs/design-바이오로이드-생산과-통신판매.md §8
//
// - 간식은 한 사람이 하루에 하나(<id>_treat), 용품은 한 사람이 한 주에 하나(<id>_play). 하루 마감과 일요일 밤에 풀린다.
// - 건네면 숫자는 바로 바뀌고, 다음 입력의 [한 일]로 모델에게 가서 장면이 된다. 글에서만 건넨 것은 숫자를 안 바꾼다 — 보조는 물건을 못 건드린다.
const T = require('./numbers');
const Q = JSON.stringify, SHOP = T.shop;
const ITEMS = ['간식', '용품'].flatMap((kind) => Object.entries(SHOP[kind]).map(([name, x]) => ({ kind, name, ...x, it: `it_${x.v}`, way: `way_${x.v}` })));
const eul = (name) => name + ((name.charCodeAt(name.length - 1) - 0xac00) % 28 > 0 ? '을' : '를');
const pick = (x, rows, other) => rows.reduceRight((rest, [name, e]) => `(${x} == ${Q(name)} ? ${e} : ${rest})`, String(other));

/** @param h { cake(파티 케이크 한 줄 — birth.js), more(택배로 오지만 건네는 물건이 아닌 것 — 서약 반지 vow.js · 방송 세트 unlock.js), gear(이 앱에서 파는 그런 물건의 줄 — 방송 세트), people, lead, int, enm, Q1, SUN, hot(더운 날 식), cold(추운 날 식), tie(좋아하는 것을 건넸을 때의 친밀도 — bond.js), sale(값 → 세일을 친 값, town.js) } */
function buildShop({ cake, more = [], gear = [], people, lead, int, enm, Q1, SUN, hot, cold, tie, sale }) {
  const moodOf = (x) => [x.mood || 0, x.cool && `(${hot} ? ${x.cool} : 0)`, x.warm && `(${cold} ? ${x.warm} : 0)`].filter((v) => v !== undefined).join(' + ');
  const effect = (x) => [x.mood && `${x.all ? '모두 ' : ''}기분 +${x.mood}`, x.cool && `더운 날 +${x.cool} 더`, x.warm && `추운 날 +${x.warm} 더`, x.cond && `컨디션 +${x.cond}`, x.fill > 5 && `포만 +${x.fill}`].filter(Boolean).join(' · ');
  const COMING = [...ITEMS, cake, ...more];   // 택배로 오는 것 — 파티 케이크와 서약 반지는 건네는 물건이 아니라 따로다
  const all = ITEMS.filter((x) => x.all).map((x) => `gift_what == ${Q(x.name)}`).join(' or ') || 'false', snack = `gift_kind == "간식"`;
  const hit = (p) => `(${p.id}_in and (gift_all or gift_who == ${Q(p.name)}))`;
  const vars = [
    ...ITEMS.map((x) => int(x.it, x.name, 0, 0, SHOP.keep, { format: '{v}개', ...Q1 })), ...ITEMS.map((x) => int(x.way, `${x.name}(오는 중)`, 0, 0, SHOP.keep, Q1)),
    int('way_feed', '사료(오는 중)', 0, 0, 9999, Q1), { id: 'parcel', label: '오늘 온 택배', type: 'text', init: '', ...Q1 },
    enm('gift_who', '건넬 사람', people.map((p) => p.name), lead.name, Q1), enm('gift_what', '건넬 물건', ITEMS.map((x) => x.name), ITEMS[0].name, Q1),
  ];
  const personVars = (p) => [int(`${p.id}_treat`, `${p.name} 오늘 간식`, 0, 0, 1, Q1), int(`${p.id}_play`, `${p.name} 이번 주 용품`, 0, 0, 1, Q1)];
  const derived = [
    { id: 'way_n', label: '오는 물건', expr: COMING.map((x) => x.way).join(' + ') },
    { id: 'way_say', label: '내일 아침 도착', expr: `(way_n > 0 ? "물건 " + way_n + "개" : "") + (way_n > 0 and way_feed > 0 ? " · " : "") + (way_feed > 0 ? "사료 " + way_feed + "포대" : "")` },
    { id: 'way_when', label: '도착하는 때', expr: 'snow_late ? "길이 열리면" : "내일"' },
    { id: 'gift_kind', label: '건넬 갈래', expr: pick('gift_what', ITEMS.map((x) => [x.name, Q(x.kind)]), '""') },
    { id: 'gift_all', label: '모두에게', expr: all },
    { id: 'gift_have', label: '가진 수', expr: pick('gift_what', ITEMS.map((x) => [x.name, x.it]), 0) },
    { id: 'gift_here', label: '건넬 사람이 있음', expr: pick('gift_who', people.map((p) => [p.name, `${p.id}_in`]), 'false') },
    { id: 'gift_done', label: '이미 씀', expr: people.map((p) => `(${hit(p)} and (${snack} ? ${p.id}_treat : ${p.id}_play) > 0)`).join(' or ') },
    { id: 'gift_mood', label: '건네면 기분', expr: pick('gift_what', ITEMS.filter((x) => x.mood).map((x) => [x.name, moodOf(x)]), 0) },
    { id: 'gift_cond', label: '건네면 컨디션', expr: pick('gift_what', ITEMS.filter((x) => x.cond).map((x) => [x.name, x.cond]), 0) },
    { id: 'gift_fill', label: '건네면 포만', expr: pick('gift_what', ITEMS.filter((x) => x.fill).map((x) => [x.name, x.fill]), 0) },
    { id: 'gift_like', label: '좋아하는 것', expr: people.map((p) => `(gift_who == ${Q(p.name)} and (gift_what == ${Q(p.snack)} or gift_what == ${Q(p.goods)}))`).join(' or ') },
    // 특별한 날 — 성탄절은 무엇이든, 가면의 밤은 간식, 밸런타인은 초콜릿, 생일과 100일은 그 사람에게(days.js)
    { id: 'gift_x', label: '오늘의 배수', expr: `day_id == "xmas" or (day_id == "mask" and ${snack}) or (day_id == "choco" and gift_what == "초콜릿") ? 2 : 1` },
    { id: 'gift_mul', label: '건넬 사람의 배수', expr: pick('gift_who', people.map((p) => [p.name, `(${p.id}_bday ? 2 : gift_x)`]), 'gift_x') },
    { id: 'gift_ok', label: '건넬 수 있음', expr: 'gift_have > 0 and gift_here and not gift_done' },
    { id: 'gift_say', label: '건네기', expr: `not gift_here ? "아직 없는 식구다" : (gift_have <= 0 ? "가진 게 없다" : (gift_done ? (${snack} ? (gift_all ? "오늘 간식을 먹은 사람이 있다" : "오늘은 간식을 먹었다") : "용품은 한 사람이 한 주에 하나") : `
      + `(gift_mood > 0 ? "기분 +" + (gift_mood + (gift_like and ${snack} ? ${SHOP.like.간식.mood} : 0)) * gift_mul : "") + (gift_mood > 0 and gift_cond > 0 ? " · " : "") + (gift_cond > 0 ? "컨디션 +" + (gift_cond + (gift_like ? ${SHOP.like.용품.cond} : 0)) * gift_mul : "") + (gift_fill > 0 ? " · 포만 +" + gift_fill : "") + (gift_like ? " · 좋아하는 것! 친밀도도 오른다" : "") + (gift_mul > 1 ? " · " + day_name + "이라 두 배!" : "")))` },
    { id: 'gift_obj', label: '건넨 것', expr: pick('gift_what', ITEMS.map((x) => [x.name, Q(eul(x.name))]), '""') },
  ];
  const like = (p, kind) => `(gift_what == ${Q(kind === '간식' ? p.snack : p.goods)} ? ${kind === '간식' ? SHOP.like.간식.mood : SHOP.like.용품.cond} : 0)`;
  const actions = [
    {
      // 한 주 치에서 모자란 만큼, 돈이 모자라면 되는 만큼. 산 개수를 먼저 담아 둔다 — 돈을 바꾸면 모자란 양도 따라 바뀐다
      id: 'buy_supply', label: '🌾 사료 채우기', mode: 'oneshot', instant: true, when: 'lack_feed > 0 and credits >= feed_price',
      inject: '[통신판매] 사료를 주문했다 — {snow_late ? "눈에 막힌 길이 열리면 온다" : "내일 아침에 온다"}.',
      effects: [{ set: 'bought', expr: 'min(lack_feed, floor(credits / feed_price))' }, { set: 'wk_feed', expr: 'wk_feed + bought * feed_price' }, { set: 'credits', expr: 'credits - bought * feed_price' }, { set: 'way_feed', expr: 'way_feed + bought' }],
    },
    {
      id: 'give', label: '🎁 건네기', mode: 'oneshot', instant: true, when: 'gift_ok',
      inject: '[선물] {gift_all ? "다 같이 모여 " + gift_obj + " 나눠 먹었다" : "매니저가 " + gift_who + "에게 " + gift_obj + " 건넸다"}{gift_like ? " — 좋아하는 것이다" : ""}{gift_mul > 1 ? " — " + day_name + "이라 더 기뻐한다" : ""}. 이 장면을 그려라. 몸과 기분이 나아진 것은 현황에 이미 들어갔다.',
      effects: [
        ...people.flatMap((p) => [
          { set: `${p.id}_mood`, expr: `${hit(p)} ? clamp(${p.id}_mood + (gift_mood + ${like(p, '간식')}) * (${p.id}_bday ? 2 : gift_x), 0, 100) : ${p.id}_mood` },
          { set: `${p.id}_cond`, expr: `${hit(p)} ? clamp(${p.id}_cond + (gift_cond + ${like(p, '용품')}) * (${p.id}_bday ? 2 : gift_x), 0, 100) : ${p.id}_cond` },
          { set: `${p.id}_sat`, expr: `${hit(p)} ? clamp(${p.id}_sat + gift_fill, 0, 100) : ${p.id}_sat` },
          { set: `${p.id}_int`, expr: `${hit(p)} ? min(${p.id}_int + ${tie(p, `gift_what == ${Q(p.snack)}`, `gift_what == ${Q(p.goods)}`)}, ${T.bond.top}) : ${p.id}_int` },
          { set: `${p.id}_choco`, expr: `${p.id}_choco or (day_id == "choco" and gift_what == "초콜릿" and ${hit(p)})` },
          { set: `${p.id}_treat`, expr: `${hit(p)} and ${snack} ? 1 : ${p.id}_treat` }, { set: `${p.id}_play`, expr: `${hit(p)} and not (${snack}) ? 1 : ${p.id}_play` },
        ]),
        ...ITEMS.map((x) => ({ set: x.it, expr: `${x.it} - (gift_what == ${Q(x.name)} ? 1 : 0)` })),
      ],
    },
  ];
  const NIGHT = [
    ...people.flatMap((p) => [{ set: `${p.id}_treat`, expr: '0' }, { set: `${p.id}_play`, expr: `${SUN} ? 0 : ${p.id}_play` }]),
    // 이튿날 아침 도착 — 온 것을 글로 남기고(현황에 하루 뜬다) 보관함에 넣는다. 폭설로 길이 막힌 동안에는 안 오고, 길이 열린 아침에 한꺼번에 온다(snow_late — weather.js)
    { set: 'parcel', expr: `snow_late ? "" : ${COMING.map((x) => `(${x.way} > 0 ? ${Q(`${x.name} `)} + ${x.way} + "개 " : "")`).join(' + ')} + (way_feed > 0 ? "사료 " + way_feed + "포대" : "")` },
    ...COMING.flatMap((x) => [{ set: x.it, expr: `snow_late ? ${x.it} : min(${x.it} + ${x.way}, ${x.keep || SHOP.keep})` }, { set: x.way, expr: `snow_late ? ${x.way} : 0` }]),
    { set: 'feed', expr: 'feed + (snow_late ? 0 : way_feed)' }, { set: 'way_feed', expr: 'snow_late ? way_feed : 0' },
  ];
  const GROUP = { 간식: '🍰 간식 — 한 사람이 하루에 하나', 용품: '🔞 성인용품 — 한 사람이 한 주에 하나' };
  const tab = {
    // 이름은 '상점' — 도트 글꼴이 ㅌ을 ㄷ처럼 그려 '통신판매'가 '동신판매'로 읽힌다(톡방 → 메신저와 같은 까닭)
    id: 'mail', label: '상점', icon: '🛒', view: 'board', actFirst: true, sub: `{sale_left > 0 ? "🛍️ ${Math.round(T.events.sale.off * 10)}할 세일 — " + (sale_left == 1 ? "오늘까지" : sale_left + "일 남음") + (way_say != "" ? " · " : "") : ""}{way_say != "" ? way_when + " 도착: " + way_say : (sale_left > 0 ? "" : "통신판매 — 간식 · 용품 · 사료 · 오락")}`,
    note: '통신판매. 아무 날이나 주문하면 다음 날 아침에 온다. 간식은 기분, 용품은 컨디션을 올린다. 좋아하는 것을 주면 더 오른다. 오락용품은 휴게실에 둔다. 한 판에 참여자만 회복한다.',
    slots: [{ var: 'gift_who', label: '건넬 사람', say: '{gift_here ? "" : "아직 없는 식구"}', keep: true }, { var: 'gift_what', label: '건넬 물건', say: '가진 것 {gift_have}개', keep: true, bad: 'gift_have <= 0' }],
    choices: {
      ...Object.fromEntries(people.map((p) => [p.name, { note: `기분 {${p.id}_mood} · 컨디션 {${p.id}_cond} · 좋아하는 것 ${p.snack}, ${p.goods}{${p.id}_treat > 0 ? " · 오늘 간식 먹음" : ""}{${p.id}_play > 0 ? " · 이번 주 용품 씀" : ""}`, ...(p.start ? {} : { when: `${p.id}_in`, lock: '아직 없는 식구' }) }])),
      ...Object.fromEntries(ITEMS.map((x) => [x.name, { group: x.kind === '간식' ? '간식' : '성인용품', note: `${effect(x)} · 가진 것 {${x.it}}개`, when: `${x.it} > 0`, lock: `가진 게 없다 · ${effect(x)}` }])),
    },
    items: [{ var: cake.way, label: cake.name, icon: cake.icon, group: '🎂 축하 — 생일과 100일의 저녁 파티', cost: sale(cake.cost), max: cake.keep, button: '사기', tally: 'wk_gift', requires: `${cake.requires} and ${cake.it} + ${cake.way} < ${cake.keep}`, requiresLabel: cake.requiresLabel, note: `${cake.note}{${cake.it} > 0 ? " · 보관 " + ${cake.it} : ""}{${cake.way} > 0 ? " · " + way_when + " " + ${cake.way} : ""}` },
      ...ITEMS.map((x) => ({ var: x.way, label: x.name, icon: x.icon, group: GROUP[x.kind], cost: sale(x.cost), max: SHOP.keep, button: '사기', tally: 'wk_gift', requires: `${x.it} + ${x.way} < ${SHOP.keep}`, requiresLabel: '보관함이 찼다',
      note: `${effect(x)}{${x.it} > 0 ? " · 보관 " + ${x.it} : ""}{${x.way} > 0 ? " · " + way_when + " " + ${x.way} : ""}` })), ...gear],
    actions: ['give', 'buy_supply'],
    actionInfo: {
      give: { title: '🎁 {gift_all ? "다 같이" : gift_who + "에게"} {gift_what}', note: '{gift_say}', button: '건네기' },
      buy_supply: { title: '🌾 사료', note: '한 포대 {feed_price}cr · 지금 {feed}포대{way_feed > 0 ? " · " + way_when + " " + way_feed + "포대 도착" : ""}. 요리를 안 먹는 날 한 사람이 한 포대 — {lack_feed > 0 ? "일요일까지 " + lack_feed + "포대 모자란다" : "일요일까지 넉넉하다"}', button: '{supply_cost}cr 채우기' },
    },
  };
  return { vars, personVars, derived, actions, NIGHT, tab };
}

module.exports = { buildShop, ITEMS };
