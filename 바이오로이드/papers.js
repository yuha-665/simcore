'use strict';
// 🧾 결과 종이 — 주간 정산 영수증 · 납품 송장 · 빚 완납 증명서. schema.js가 부른다. 모양: 시안/결과창-시안.html (유저 2026-12-26 「시안은 마음에 들어」)
//   · 하루 마감 · 구매처럼 자주 누르는 것에는 안 단다 — 날마다 나오면 특별한 것이 안 특별해진다.
//   · was_이름 = 단추를 누르기 전의 값(엔진 papers). 보너스와 등급은 처리하면서 바뀌므로 누르기 전 것을 읽는다.
const T = require('./numbers'), { rentSay } = require('./level');
const Q = JSON.stringify;

/** @param h { people, goods: { 품목: { v, unit } }, book: [[id, 이름]], incomes: [id], outgoes: [id], buyers: { 품목: 주문처 }, icons: { 품목: 그림 }, none: 주문 없음의 값 } */
function buildPapers({ more = [], people, goods, book, incomes, outgoes, buyers, icons, none }) {
  const by = (f) => Object.entries(goods).reduceRight((rest, [j, g]) => `(order_good == ${Q(j)} ? ${f(j, g)} : ${rest})`, '""'), qty = `(${Object.keys(goods).reduceRight((rest, j) => `(order_good == ${Q(j)} ? ${T.goods[j].order} : ${rest})`, '1')})`;
  const day = '{month}월 {dom}일', unit = by((j, g) => Q(g.unit)), sells = Object.values(goods).map((g) => `sell_${g.v}`), best = 'net_best > 0 and wk_net > net_best', dealt = `order_good != ${Q(none)} and deal_n > 0`;
  const side = (ids, sign) => ids.map((id) => ({ label: book.find(([k]) => k === id)[1], value: `{wk_${id} < 0 ? "−" + abs(wk_${id}) : "${sign}" + wk_${id}}`, when: `wk_${id} != 0` }));
  const signed = (v) => `{${v} < 0 ? "−" + abs(${v}) : "+" + ${v}}`;
  return {
    on: true, maker: '섹터 7 정제소', items: [
      {
        id: 'week', look: 'receipt', after: ['pay_interest'], title: '섹터 7 정제소', sub: `{week}주차 정산 · ${day} 일요일`,
        rows: [...side(incomes, '+'), { line: true }, ...side(outgoes, '−'), { line: true }, { label: '남은 빚', value: '{debt_say}cr', when: 'debt > 0' }],
        total: { label: '순수익', value: `${signed('wk_net')}cr` },
        bars: [{ label: '지난주', have: 'lw_net', show: signed('lw_net'), when: 'week > 1' }, { label: '이번 주', have: 'wk_net', show: signed('wk_net'), when: 'week > 1' }],
        stamp: [{ when: best, text: '대흑자' }, { when: 'wk_net >= 0', text: '흑자' }, { text: '적자', tone: 'blue' }], badge: [{ when: best, text: '지금까지 최고' }], note: '{wk_net >= 0 ? "수고하셨습니다" : "다음 주는 나아질 거예요"}',
      },
      {
        // 장터에서 다 팔아도 주문 몫부터 채워진다 — 그때도 나온다
        id: 'order_done', look: 'box', after: ['deliver', ...sells], when: `${dealt} and order_left <= 0`, title: '납품 송장', sub: day, icon: `{${by((j) => Q(icons[j]))}}`,
        total: { label: '{order_good}', value: `{${qty}}{${unit}}` }, gauge: { have: qty, need: qty },
        rows: [{ label: '받은 값', value: '{credits - was_credits - was_order_bonus - promo_n}cr' }, { label: '방송 덤', value: '+{promo_n}cr', when: 'promo_n > 0' }, { label: '{order_feast != "" ? "대목 보너스" : "주문 보너스"}', value: '+{was_order_bonus}cr' }, { label: '명성', value: '+{fame - was_fame}' }],
        note: `받는 곳 · {${by((j) => Q(buyers[j]))}}`, stamp: [{ text: '납품 완료' }], badge: [{ when: 'rank > was_rank', text: '정제소 등급 ▸ {rank_name}' }, { when: 'order_feast != ""', text: '{feast_done}' }],
      },
      {
        id: 'order_part', look: 'memo', after: ['deliver', ...sells], when: `${dealt} and order_left > 0`, title: `주문 몫으로 {order_good} {deal_n}{${unit}}`,
        sub: `{${qty}}{${unit}} 가운데 {${qty} - order_left}{${unit}} · 남은 것 {order_left}{${unit}}`, gauge: { have: `${qty} - order_left`, need: qty },
      },
      {
        id: 'debt_free', look: 'cert', after: ['pay_principal', 'pay_big', 'pay_all'], when: 'debt <= 0', title: '완납 증명서', sub: `중앙신용청 · ${day}`,
        text: '섹터 7 정제소에 딸려 있던 빚', amount: '{debt_from_say}cr', more: '전액을 마지막 한 푼까지 갚았음을 증명한다.', sign: '중앙신용청 출납관', seal: '채무 말소', stamp: [{ text: '완납' }],
        old: { title: '차용증', text: `섹터 7 정제소를 넘겨받는 이는 아래의 빚을 함께 떠안${rentSay('으며, 다 갚을 때까지 매주 일요일에 이자를 낸다', '는다. 이자는 받지 않는다')}.`, amount: '금 {debt_from_say}cr', more: '담보 — 정제소 건물과 설비 일체', sign: '채권자 중앙신용청' },
        photo: { note: '이제 여기는 우리 공장', bg: 'bg.lounge', people: people.filter((p) => p.eyes).map((p) => { const [no, [x, y]] = Object.entries(p.eyes).at(-1); return { img: `${p.key}.${p.outfit}.smile.${no}`, x, y, when: `${p.id}_in`, by: `${p.id}_bond * 1000 + ${p.id}_int` }; }) },
      },
      ...more,   // 일력 · 상장 · 한 해 결산 — days.js
    ],
  };
}
module.exports = { buildPapers };
