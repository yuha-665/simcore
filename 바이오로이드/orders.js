'use strict';
// 📦 장터의 개인 의뢰. 정기 납품과 다른 장부를 쓰고, 실제 물건을 넘길 때만 창고에서 뺀다.
const T = require('./numbers'), { upSale } = require('./feats'), { sold } = require('./planet');
const Q = JSON.stringify, DAYS = ['오늘', '내일', '모레', '3일 뒤', '4일 뒤', '5일 뒤', '6일 뒤', '7일 뒤'];
const ASK = ['ask_buyer', 'ask_good', 'ask_qty', 'ask_when'];
const set = (id, expr) => ({ set: id, expr: String(expr) });
const text = (id, label, extra = {}) => ({ id, label, type: 'text', init: '', quiet: true, ...extra });
const pick = (pairs, other) => pairs.reduceRight((r, [when, value]) => `(${when} ? ${value} : ${r})`, String(other));

function buildOrders({ goods, int, enm, Q1, byGood, lit: { led, board, boards }, people }) {
  const names = Object.keys(goods), limit = Math.max(...names.map((j) => T.goods[j].order));
  const nameOf = (x) => byGood(x, (j, g) => Q(g.unit), '""');
  const value = (f) => byGood('side_good', f, 0);
  const day = (id, label, init = 0) => int(id, label, init, -1, 999999, Q1);
  const vars = [
    enm('side_stage', '개인 의뢰', ['없음', '제안', '수락', '거절', '완료', '만료'], '없음', Q1),
    text('side_buyer', '의뢰인'), text('side_title', '부탁한 일'), text('side_from', '의뢰가 온 곳'),
    enm('side_good', '의뢰 품목', ['없음', ...names], '없음', Q1),
    int('side_qty', '의뢰 수량', 0, 0, limit, Q1), int('side_left', '더 보낼 수량', 0, 0, limit, Q1),
    int('side_add', '단위당 웃돈', 0, 0, 99999, Q1), int('side_paid', '받은 의뢰 대금', 0, 0, 99999999, Q1),
    int('side_no', '의뢰 번호', 0, 0, 999999, Q1), day('side_due', '의뢰 마감일'), day('side_end', '의뢰가 끝난 날', -1), day('side_next', '다음 마을 의뢰'), day('side_check', '의뢰 확인일', -1),
    // 한 응답에 완성된 부탁만 의뢰로 옮긴다. 수량은 소수·상한 초과를 거르기 전 반올림되지 않게 받는다.
    text('ask_buyer', '의뢰인 후보', { maxLength: 24, desc: '이번 장면에서 외부 NPC가 정제소 물건을 따로 사거나 공급해 달라고 구체적으로 요청할 때만 앞뒤 공백 없이 이름을 적고 ask_good, ask_qty, ask_when도 함께 보고. 정기 주문·소문·단순 관심·이미 처리한 부탁은 제외. 거래 일정은 plans에 중복 기록하지 않는다.' }),
    enm('ask_good', '개인 의뢰 품목 후보', ['없음', ...names], '없음', Q1),
    { id: 'ask_qty', label: '요청한 수량', type: 'float', init: 0, min: -1, max: limit + 1, desc: '요청한 수량을 양의 정수로(병·L·kg). 수량을 맡기면 0. 금액은 적지 않는다.', ...Q1 },
    enm('ask_when', '개인 의뢰 기한', ['미정', ...DAYS, '조건 협의'], '미정', { ...Q1, desc: '기한은 오늘 기준. 실제 구매 부탁이 있으나 조건을 맡기면 조건 협의. 단순 문의나 이레를 넘는 기한은 네 칸 모두 생략.' }),
  ];
  const hasAsk = 'ask_buyer != "" or ask_good != "없음" or ask_qty != 0 or ask_when != "미정"';
  const ready = 'begun and elapsed > 0 and not side_live and elapsed > side_end and side_plan_qty == 0';
  const allow = ASK.map((id) => ({ id, when: `${ready} and not (${hasAsk})` }));
  const validName = ['매니저', '매니져', '없음', 'NPC', ...people.map((p) => p.name)].map((n) => `ask_buyer != ${Q(n)}`).join(' and ');
  const clean = ['<', '>', '[', ']', '{', '}', '\n', '\r', '\t', '\u00a0', '\u3000', '\u200b', '@'].map((ch) => `not has(ask_buyer, "${ch}")`).join(' and ');
  const term = pick(DAYS.map((name, i) => [`ask_when == ${Q(name)}`, i]), T.side.days);
  const valid = `count(ask_buyer) >= 1 and count(ask_buyer) <= 20 and not has(" " + ask_buyer + " ", "  ") and ${validName} and ${clean} and ask_good != "없음" and (ask_qty > 0 or (ask_qty == 0 and ask_when == "조건 협의")) and ask_qty == floor(ask_qty) and ask_qty <= ${byGood('ask_good', (j) => T.goods[j].order, 0)} and ask_when != "미정"`;

  // 이전 판 달력의 감정 약속은 오늘·내일의 정확한 항목만 찾는다. 임의의 일정에서 숫자를 읽거나 승인하지 않는다.
  const oldQty = (offset) => `side_stage == "없음" and count(plans) > 0 ? ${pick(Array.from({ length: T.goods.술.order }, (_, i) => [`has(plans, "브램에게 술 ${i + 1}병 감정·판매 @" + (elapsed + ${offset}))`, i + 1]), 0)} : 0`;
  const dow = pick(['일', '월', '화', '수', '목', '금'].map((d, i) => [`(dow + side_days) % 7 == ${i}`, Q(d)]), '"토"');
  const derived = [
    { id: 'side_old_today', label: '오늘 술 감정 약속', expr: oldQty(0) },
    { id: 'side_old_next', label: '내일 술 감정 약속', expr: oldQty(1) },
    { id: 'side_plan_qty', label: '달력의 감정 수량', expr: 'side_old_today > 0 ? side_old_today : side_old_next' },
    { id: 'side_live', label: '진행 중인 의뢰', expr: '(side_stage == "제안" or side_stage == "수락") and elapsed <= side_due' },
    { id: 'side_days', label: '의뢰 남은 날', expr: 'side_due - elapsed' },
    { id: 'side_deadline', label: '개인 의뢰 기한', expr: `side_days < 0 ? "기한 지남" : (side_days == 0 ? "오늘" : (side_days == 1 ? "내일" : side_days + "일 뒤")) + "(" + ${dow} + ")까지"` },
    { id: 'side_unit', label: '개인 의뢰 단위', expr: nameOf('side_good') },
    { id: 'side_stock', label: '개인 의뢰 재고', expr: value((j, g) => g.v) },
    { id: 'side_n', label: '이번에 넘길 수량', expr: 'min(side_left, side_stock)' },
    { id: 'side_base', label: '이번에 넘길 물건의 원래 값', expr: value((j, g) => `round((${g.val} > 0 ? ${g.val} : ${g.v} * ${T.goods[j].price[1]}) * side_n / max(1, ${g.v}))`) },
    { id: 'side_cash', label: '이번 납품 대금', expr: 'side_base + side_n * side_add' },
    { id: 'side_est', label: '남은 의뢰 예상액', expr: `side_cash + (side_left - side_n) * (side_add + ${value((j) => T.goods[j].price[1])})` },
    { id: 'side_terms', label: '개인 의뢰서', expr: 'side_buyer + " · " + side_good + " " + side_qty + side_unit + " · " + side_deadline' },
    { id: 'side_progress', label: '개인 의뢰 진행', expr: 'side_good + " " + (side_qty - side_left) + "/" + side_qty + side_unit + " · 받은 돈 " + side_paid + "cr"' },
  ];

  // 시세가 높으면 제안할 때의 웃돈을 고정하고, 낮으면 감액을 면제한다. 품질은 납품하는 재고의 실제 가액이다.
  const offer = (source, buyer, title, good, qty, days) => [
    set('side_buyer', buyer), set('side_title', title), set('side_from', Q(source)),
    set('side_good', good), set('side_qty', qty), set('side_left', 'side_qty'), set('side_due', `elapsed + (${days})`),
    set('side_add', `max(0, ${value((j, g) => g.v + '_adj')})`), set('side_paid', 0),
    set('side_no', 'side_no + 1'), set('side_next', `elapsed + ${T.side.gap}`), set('side_stage', Q('제안')),
  ];
  const restore = offer('달력', Q('브램 머서'), Q('잡화점 술 감정'), Q('술'), 'side_plan_qty', 'side_old_today > 0 ? 0 : 1');
  // 마을 부탁은 축제·날씨가 먼저, 평소에는 주마다 다른 품목부터 본다. 가진 게 없고 만들 사람도 없으면 건너뛴다.
  const pool = Object.entries(T.side.jobs);
  for (const [j, g] of Object.entries(goods)) derived.push({
    id: 'side_can_' + g.v, label: j + ' 의뢰 가능',
    expr: `${g.v} > 0 or on_${g.v} > 0`,
  });
  const available = (j) => 'side_can_' + goods[j].v;
  const festival = 'day_next_in == 1 and day_next_kind == "festival"';
  const rotating = pool.map(([j], i) => [`week % ${pool.length} == ${i} and ${available(j)}`, Q(j)]);
  derived.push({ id: 'side_pick', label: '필요한 물건', expr: pick([
    [`${festival} and side_can_liquor`, Q('술')], ['temp >= 32 and side_can_water', Q('식수')],
    ['temp <= 0 and side_can_fuel', Q('연료')], ...rotating, ...pool.map(([j]) => [available(j), Q(j)]),
  ], '""') });
  const job = (key) => byGood('side_pick', (j) => Q(T.side.jobs[j][key]), key === 'qty' ? 0 : '""');
  const town = offer('마을', job('buyer'), `${festival} and side_pick == "술" ? "축제 전날 술집 주문" : (${job('title')})`, 'side_pick', job('qty'), `${festival} ? 1 : ${T.side.days}`);
  const events = [
    { id: 'side_expire', when: 'side_check == elapsed and (side_stage == "수락" or side_stage == "제안") and elapsed > side_due',
      effects: [set('side_stage', Q('만료')), set('side_end', 'elapsed')], notify: '[개인 의뢰 만료] {side_buyer}의 부탁은 기한이 지났다. 이미 납품한 대금은 그대로이고 위약금은 없다.' },
    { id: 'side_saved', when: 'side_plan_qty > 0', effects: restore },
    { id: 'side_request', when: `${ready} and ${valid} and not ((ask_buyer == side_buyer or (ask_buyer == "브램" and side_buyer == "브램 머서")) and ask_good == side_good and elapsed <= side_due)`,
      effects: offer('대화', 'ask_buyer == "브램" ? "브램 머서" : ask_buyer', 'ask_good + " 납품 부탁"', 'ask_good', `ask_qty > 0 ? ask_qty : ${byGood('ask_good', (j) => T.side.jobs[j].qty, 0)}`, term) },
    { id: 'side_clear', when: hasAsk, effects: [set('ask_buyer', '""'), set('ask_good', '"없음"'), set('ask_qty', 0), set('ask_when', '"미정"')] },
    { id: 'side_town', when: `side_check == elapsed and ${ready} and elapsed >= ${T.side.start} and elapsed >= side_next and vy_on == "" and not snow_shut and (dow == 2 or (${festival}) or (temp >= 32 and side_can_water) or (temp <= 0 and side_can_fuel)) and side_pick != ""`,
      effects: town },
  ];

  // 한 건의 재고·가액·수입을 먼저 굳힌 뒤에만 수량을 바꾼다. 정기 주문(order_left)과 이중으로 실적을 세지 않는다.
  const pending = 'side_live and side_stage == "제안"', active = 'side_live and side_stage == "수락"';
  const action = (id, label, when, effects, inject) => ({ id, label, mode: 'oneshot', instant: true, when, effects, inject });
  const actions = [
    action('side_open', '달력의 의뢰 보기', 'side_plan_qty > 0', restore, '[개인 의뢰] 달력에 적어 둔 브램의 술 감정 부탁을 확인했다. 아직 수락하지 않았다.'),
    action('side_accept', '의뢰 수락', pending, [set('side_stage', Q('수락'))], '[개인 의뢰 수락] {side_terms}. 장터에서 직접 납품할 예정이다. 아직 건넨 물건이나 받은 돈은 없다.'),
    action('side_decline', '의뢰 거절', pending, [set('side_stage', Q('거절')), set('side_end', 'elapsed')], '[개인 의뢰 거절] {side_buyer}의 {side_good} 부탁을 정중히 거절했다. 같은 약속이 달력에 남아 있어도 이 거래는 취소됐다.'),
    action('side_deliver', '개인 의뢰 납품', active + ' and side_n > 0', [
      set('deal_n', 'side_n'), set('deal_val', 'side_base'), set('side_last', 'side_cash'),
      set('credits', 'credits + side_last'), set('wk_sell', 'wk_sell + side_last'), set('side_paid', 'side_paid + side_last'),
      ...upSale('side_add', 'side_last'),
      ...Object.entries(goods).flatMap(([j, g]) => {
        const hit = `side_good == ${Q(j)}`;
        return [sold(g.v, `(${hit} ? side_last : 0)`), set(g.val, `${hit} ? max(0, ${g.val} - deal_val) : ${g.val}`), set(g.v, `${hit} ? ${g.v} - deal_n : ${g.v}`)];
      }),
      set('side_left', 'side_left - deal_n'), set('side_end', 'side_left == 0 ? elapsed : side_end'), set('side_stage', 'side_left == 0 ? "완료" : "수락"'),
    ], '[개인 의뢰 납품] {side_buyer}에게 {side_good} {deal_n}{side_unit} 납품, {side_last}cr 입금. {side_left == 0 ? "완료. 총 " + side_paid + "cr을 받았다." : side_left + side_unit + " 남았다."} 정기 주문과는 별개다.'),
  ];
  vars.push(int('side_last', '이번 의뢰 수입', 0, 0, 99999999, Q1));

  const tab = {
    id: 'orders', under: 'shop', label: '개인 의뢰', top: true, icon: '📦', badge: 'side_live or side_plan_qty > 0 ? 1 : 0',
    note: '정기 주문과 별도로 한 건씩 받는다. 요일에 관계없이 가진 만큼 나눠 보낼 수 있다. 기한이 지나도 벌금은 없다.',
    template: boards(board('📦 {side_stage == "없음" ? "개인 의뢰" : side_title + " · " + side_stage}',
      `<p>${led('{side_live ? side_terms : (side_stage == "없음" ? (side_plan_qty > 0 ? "달력에 남은 부탁이 있다" : "지금은 들어온 부탁이 없다") : side_buyer + " · " + side_progress)}')}</p>`
      + '<p>{side_live ? "창고 " + side_stock + side_unit + " · " + side_progress : ""}</p>'
      + '<p>{side_live ? "남은 물량 예상 " + side_est + "cr · " + (side_add > 0 ? "1" + side_unit + "당 웃돈 +" + side_add + "cr" : "시세 하락분 보전") : ""}</p>'
      + '<p>{side_live ? "실제 등급으로 정산한다. 모자란 수량은 보통 등급으로 예상했다." : ""}</p>')),
    actions: actions.map((a) => a.id),
    actionInfo: {
      side_open: { title: '브램 머서 · 술 {side_plan_qty}병', note: '달력에서 확인한 약속. 의뢰 내용을 먼저 본다.', button: '의뢰 보기', showWhen: 'side_plan_qty > 0' },
      side_accept: { title: '의뢰 수락', note: '수락한 뒤 직접 납품한다. 재고는 따로 빼 두지 않는다.', button: '수락하기', showWhen: pending },
      side_decline: { title: '의뢰 거절', note: '거절해도 불이익은 없다.', button: '거절하기', showWhen: pending },
      side_deliver: { title: '{side_buyer}에게 납품', note: '{side_n > 0 ? "" + side_n + side_unit + " · " + side_cash + "cr 입금" : side_good + " 재고가 없다"}', button: '{side_n > 0 ? "납품하기" : "재고 없음"}', showWhen: active },
    },
  };
  return {
    vars, derived, events, actions, allow, tab,
    // ⏩가 미리 훑는 날에는 새 제안이나 미수락 제안의 만료가 발목을 잡지 않게 한다.
    onTurn: set('side_check', 'elapsed'),
    count: { label: '개인 의뢰 마감', icon: '📦', in: 'side_days', when: active },
    need: ['(side_live and side_stage == "수락" and side_days == 0) or side_plan_qty > 0', '개인 의뢰 기한과 달력의 약속을 확인할 때다'],
    todo: [
      { when: 'side_plan_qty > 0', text: '📦 브램의 술 감정 약속 — 의뢰 보기', tab: 'orders', tone: 'warn' },
      { when: pending, text: '📦 새 의뢰 — {side_terms} · 수락 / 거절', tab: 'orders', tone: 'warn' },
      { when: active, text: '📦 {side_buyer} — {side_good} {side_left}{side_unit} 남음 · {side_deadline}', tab: 'orders', tone: 'warn' },
    ],
    line: '{side_live ? "개인 의뢰(" + side_stage + ") " + side_terms + " · " + side_progress + (side_stage == "제안" ? " — 매니저의 수락을 기다린다." : " — 남은 " + side_left + side_unit + "은 장터에서 납품한다.") : (side_plan_qty > 0 ? "달력의 술 감정 약속은 아직 제안이다." : (side_end == elapsed or (side_end >= 0 and elapsed <= side_due) ? "개인 의뢰 " + side_stage + " — " + side_buyer + " · " + side_progress : ""))}',
  };
}

module.exports = { buildOrders };
