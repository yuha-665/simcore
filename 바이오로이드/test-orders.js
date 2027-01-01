'use strict';

// tycoon-vars.js에서 호출. 2187년 4월 11일 수요일은 경과 10일, 이튿날 목요일은 11일.
module.exports = function ({ S, SC, check, fresh, withVars, turn, look, screen, J }) {
  const E = SC.require('engine'), time = SC.require('time'), Q = { ...S, rules: { ...S.rules } };
  delete Q.rules.randomEvents;
  const date = (d) => time.epochFrom({ y: 2187, m: 4, d, h: 10, mi: 0 });
  const start = (vars = {}) => fresh(Q, { time_epoch: date(11), order_good: '우유', order_left: 45, order_weeks: 2, market: '평소 값', liquor: 8, liquor_val: 192, ...vars });
  const ask = { ask_buyer: '브램 머서', ask_good: '술', ask_qty: 8, ask_when: '내일' };
  const reply = (s, changes = {}) => turn(Q, s, { changes }).state;
  const push = (s, id) => E.runInstant(Q, s, 'side_' + id);
  const ledger = ({ vars: v }) => [v.credits, v.wk_sell, v.liquor, v.liquor_val, v.order_left];
  const untouched = (s) => J(ledger(s)) === J([600, 0, 8, 192, 45]);

  check('개인 의뢰 — RP 제안은 수락 전까지 장부를 건드리지 않고 장터에 두 선택지가 뜬다', () => {
    const s = reply(start(), { ...ask, credits: 5000, liquor: -8, liquor_val: -192, wk_sell: 5000, order_left: -45, side_paid: 5000, side_stage: '완료' });
    const v = s.vars, h = screen(Q, s, 'orders'), a = [v.side_stage, v.side_buyer, v.side_good, v.side_qty, v.side_due];
    return [J(a) === J(['제안', '브램 머서', '술', 8, 11]) && untouched(s) && !v.side_paid && !push(s, 'deliver').done &&
      ['브램', '술', '8', '수락', '거절'].every((x) => h.includes(x)) && !/[{}]|undefined|NaN/.test(h), J([a, ledger(s), h.slice(0, 210)])];
  });
  check('개인 의뢰 — 불완전한 두 응답을 합치지 않고 잘못된 품목이나 수량도 버린다', () => {
    const one = reply(start(), { ask_buyer: ask.ask_buyer, ask_good: ask.ask_good }), two = reply(one, { ask_qty: 8, ask_when: '내일' });
    const all = [one, two, ...[{ ask_good: '금괴' }, { ask_qty: 0 }, { ask_qty: -1 }, { ask_qty: 999999 }].map((bad) => reply(start(), { ...ask, ...bad }))];
    return [all.every((s) => s.vars.side_stage === '없음' && untouched(s)), J(all.map((s) => s.vars.side_stage))];
  });
  check('개인 의뢰 — 거절한 부탁은 곧바로 다시 뜨지 않고 수락한 기한도 재요청으로 바뀌지 않는다', () => {
    const s = reply(start(), ask), no = push(s, 'decline'), again = reply(no.state, ask);
    const yes = push(s, 'accept'), kept = reply(yes.state, { ...ask, ask_qty: 3, ask_when: '모레', side_due: 100, side_left: -8 });
    const v = kept.vars;
    return [no.done && no.state.vars.side_stage === '거절' && !push(again, 'accept').done && untouched(again) &&
      yes.done && v.side_stage === '수락' && v.side_due === 11 && v.side_left === 8 && untouched(kept) && !push(kept, 'accept').done,
      J([no.state.vars.side_stage, again.vars.side_stage, v.side_stage, v.side_due, v.side_left])];
  });
  check('개인 의뢰 — 기존 달력의 목요일 판매 약속은 전날과 당일에 제안만 하고 다음 날에는 사라진다', () => {
    const plans = ['브램에게 술 8병 감정·판매 @11'], days = [11, 12, 13].map((d) => reply(start({ plans, time_epoch: date(d) })));
    const rows = days.map(({ vars: v }) => [v.side_stage, v.side_good, v.side_qty, v.side_due]);
    return [days.every(untouched) && rows.slice(0, 2).every((a) => J(a) === J(['제안', '술', 8, 11])) && rows[2][0] === '없음', J(rows)];
  });
  check('개인 의뢰 — 기한 당일은 납품 가능, 지나면 만료되어 재고와 대금이 그대로다', () => {
    const s = push(reply(start(), ask), 'accept').state, due = reply(withVars(s, { time_epoch: date(12) })), late = reply(withVars(due, { time_epoch: date(13) }));
    return [push(due, 'deliver').done && late.vars.side_stage === '만료' && !push(late, 'deliver').done && untouched(late), J([due.vars.side_stage, late.vars.side_stage, ledger(late)])];
  });
  check('개인 의뢰 — 빈 창고에서 수락 후 분납, 제안 때의 웃돈과 등급별 재고가액을 보전하고 정기 주문과 분리한다', () => {
    const market = Q.vars.find((x) => x.id === 'market').enum.find((x) => x.includes('술 +'));
    const s = reply(start({ order_good: '술', order_left: 15, liquor: 0, liquor_val: 0, market }), ask), adj = look(Q, s, 'liquor_adj');
    const yes = push(withVars(s, { market: '평소 값' }), 'accept').state;
    const part = push(withVars(yes, { liquor: 3, liquor_val: 72 }), 'deliver'), v = part.state.vars;
    // 다음 입고 9병 중 5병만 넘긴다. 나머지 4병과 남은 가액을 정기 주문이 그대로 쓸 수 있다.
    const done = push(withVars(part.state, { liquor: 9, liquor_val: 211 }), 'deliver'), t = done.state.vars;
    const first = 72 + 3 * adj, paid = first + Math.round(211 * 5 / 9) + 5 * adj, twice = push(done.state, 'deliver');
    return [adj > 0 && !push(yes, 'deliver').done && part.done && v.side_left === 5 && v.side_paid === first && J(ledger(part.state)) === J([600 + first, first, 0, 0, 15]) &&
      done.done && t.side_stage === '완료' && t.side_left === 0 && t.side_paid === paid && !twice.done && J(ledger(twice.state)) === J([600 + paid, paid, 4, 94, 15]),
      J([adj, v.side_left, v.side_paid, ledger(part.state), t.side_stage, t.side_left, t.side_paid, ledger(done.state)])];
  });
  check('개인 의뢰 — 시세가 내려간 날 전량 납품해도 원래 가액을 한 번만 지급한다', () => {
    const market = Q.vars.find((x) => x.id === 'market').enum.find((x) => x.includes('술 −')), s = reply(start({ market }), ask);
    const r = push(push(s, 'accept').state, 'deliver'), v = r.state.vars;
    return [look(Q, s, 'liquor_adj') < 0 && r.done && v.side_stage === '완료' && v.side_paid === 192 && J(ledger(r.state)) === J([792, 192, 0, 0, 45]) && !push(r.state, 'deliver').done,
      J([v.side_stage, v.side_paid, ledger(r.state)])];
  });
  check('개인 의뢰 — 명시적인 조건 협의만 기본 조건으로 제안하고, 누락·소수·잘못된 대상은 받지 않는다', () => {
    const terms = { ...ask, ask_qty: 0, ask_when: '조건 협의' };
    const v = reply(start(), terms).vars, exact = reply(start(), { ...terms, ask_qty: 5 }).vars;
    const invalid = [{ ask_when: '미정' }, { ask_buyer: '아즈키' }, { ask_buyer: '아즈키 ' }, { ask_buyer: ' 브램' }, { ask_buyer: '브램\t' }, { ask_qty: 3.5 }, { ask_qty: -1 }, { ask_buyer: '<이름>' }];
    const blocked = invalid.every((part) => reply(start(), { ...terms, ...part }).vars.side_stage === '없음');
    return [blocked && v.side_stage === '제안' && v.side_qty === 8 && v.side_due === 13 && exact.side_qty === 5, J([blocked, v.side_qty, v.side_due])];
  });
  check('개인 의뢰 — 화요일·축제·폭염·한파와 재고·담당 조건, 한 건씩 제안', () => {
    const at = (d, v) => reply(start({ time_epoch: date(d), a_job: '농장', temp: 20, liquor: 0, liquor_val: 0, ...v }));
    const orders = [at(10, { a_job: '우유' }), at(10, { honey: 1 }), at(20, { liquor: 8 }), at(11, { water: 20, temp: 33 }), at(11, { temp: -3, a_job: '연료' })];
    const g = orders.map((s) => s.vars.side_good), v = orders[2].vars;
    const declined = push(orders[0], 'decline').state;
    const none = [at(10, {}), at(3, { milk: 8 }), at(10, { milk: 8, side_next: 10 }), reply(declined)];
    return [J(g) === J(['우유', '꿀', '술', '식수', '연료']) && orders.every((s) => s.vars.side_stage === '제안' && s.vars.side_no === 1 && s.vars.credits === 600) &&
      v.side_due === 20 && v.side_buyer === '브램 머서' && none.every((s) => s.vars.side_stage !== '제안'), J([g, v.side_due, none.map((s) => s.vars.side_stage)])];
  });
  check('개인 의뢰 — 안내와 감사 톡은 한 번씩, 달력에 마감 표시, 빨리 가기는 마감 아침에 선다', () => {
    const msgs = (s) => s.msgr.rooms.find((r) => r.key === 'coop').msgs.filter((m) => m.go === 'orders');
    const base = start({ time_epoch: date(10), milk: 12, milk_val: 96, liquor: 0, liquor_val: 0, feed: 100, a_job: '우유' });
    const offer = reply(base), accepted = push(reply(offer), 'accept').state;
    const marked = (s) => J(SC.require('calendar').monthView(Q, s)).includes('개인 의뢰 마감');
    const ff = E.armFastForward(Q, accepted, true), stop = E.sendPhase(Q, ff.state, { rng: () => 0.45 }).state;
    const paid = push(accepted, 'deliver').state, done = reply(paid);
    const got = [msgs(offer).length, msgs(accepted).length, msgs(done).length, marked(offer), marked(accepted), marked(done), ff.armed, look(Q, stop, 'elapsed')];
    return [J(got) === J([1,1,2,false,true,false,true,12]) && msgs(done)[1].body.includes('96cr'), J(got)];
  });
  check('개인 의뢰 — 자동 매입은 제안·수락한 재고를 건드리지 않는다. 거절하면 다시 열린다', () => {
    const open = (id, s) => !!SC.require('expr').evaluate(S.rules.randomEvents.table.find((e) => e.id === id).when, E.makeLookup(S, s.vars), null);
    const pairs = [['merchant', '술'], ['market_day', '꿀']];
    const rows = pairs.map(([id, ask_good]) => {
      const base = start({ honey: 15, town_life: 1 }), s = reply(base, { ...ask, ask_good });
      return [open(id, base), open(id, s), open(id, push(s, 'accept').state), open(id, push(s, 'decline').state)];
    });
    return [rows.every((r) => J(r) === J([true,false,false,true])), J(rows)];
  });
};
