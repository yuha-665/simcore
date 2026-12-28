'use strict';
// 🧀 가공실 — 생산품을 통에 넣어 두면 엿새 뒤에 가공품이 된다. schema.js가 부른다. 표는 numbers.js의 craft. 설계: docs/design-바이오로이드-생산과-통신판매.md의 「가공실」
//
// - 통마다 무엇을 만들지 골라 두고(vat_1~3) 한 단추로 넣는다. 고른 것은 그대로 남아 다음에는 단추만 누르면 된다. 넣으면 못 뺀다.
// - 값은 넣는 순간의 등급대로 정해진다(vat_n_val). 시세는 안 탄다 — 다 된 것은 일요일에 한꺼번에 판다(craft_val). 가공품은 창고 용량도 안 잡는다.
// - 같은 것은 한 번에 한 통만. 앞 통이 가져갈 몫을 빼고 재서, 화면에 보이는 것과 넣은 결과가 같다.
const T = require('./numbers');
const Q = JSON.stringify, C = T.craft, NONE = '비움', VATS = C.vats.slice(1).map((_, i) => i + 1);
const MADE = Object.entries(C.goods).map(([name, x]) => ({ name, ...x, v: `made_${x.v}` }));
const pick = (x, f, other) => MADE.reduceRight((rest, m) => `(${x} == ${Q(m.name)} ? ${f(m)} : ${rest})`, String(other));
/** 되는 것만 가운뎃점으로 잇기(birth.js도 쓴다) — 앞에 하나라도 있으면 점을 찍는다(앞의 글을 다시 적으면 식이 줄마다 두 배로 불어난다) */
const join = (list) => list.map(([when, say], i) => `(${when} ? ${i ? `(${list.slice(0, i).map((x) => `(${x[0]})`).join(' or ')} ? " · " : "") + ` : ''}${say} : "")`).join(' + ');

/** @param h { int, enm, Q1, SUN, goods: { 품목: { v, val, unit } }, orderStock(주문 품목 재고 변수) } */
function buildCraft({ int, enm, Q1, SUN, goods, promoPlus, promoSay }) {
  const text = (id, label) => ({ id, label, type: 'text', init: '', ...Q1 }), open = (n) => `upg_craft >= ${n}`;
  const vars = [
    ...VATS.flatMap((n) => [enm(`vat_${n}`, `${n}번 통에 넣을 것`, [NONE, ...MADE.map((m) => m.name)], NONE, Q1), enm(`vat_${n}_on`, `${n}번 통`, [NONE, ...MADE.map((m) => m.name)], NONE, Q1), int(`vat_${n}_left`, `${n}번 통 남은 밤`, 0, 0, C.nights, Q1), int(`vat_${n}_val`, `${n}번 통의 값`, 0, 0, 999999, Q1)]),
    ...MADE.flatMap((m) => [int(m.v, m.name, 0, 0, 99999, { format: `{v}${m.unit}`, ...Q1 }), { id: `${m.v}_ok`, label: `${m.name} 만들어 봄`, type: 'bool', init: false, ...Q1 }]),
    int('craft_val', '가공품 값', 0, 0, 9999999, { format: '{v}cr', ...Q1 }), int('craft_n', '가공한 통', 0, 0, 99999, Q1), text('craft_out', '오늘 나온 가공품'), text('craft_did', '방금 가공실에서 한 일'),
    int('craft_put', '넣는 수', 0, 0, 99999, Q1), int('craft_cut', '넣는 값', 0, 0, 999999, Q1),
  ];

  const derived = [
    // 물건마다 — raw 지금 등급으로 든 값, get 가공한 뒤의 값, now 그냥 팔 때의 값(시세까지)
    ...MADE.flatMap((m) => { const g = goods[m.from]; return [
      { id: `${m.v}_raw`, label: `${m.name}에 드는 값`, expr: `round(${m.need} * (${g.v} > 0 and ${g.val} > 0 ? ${g.val} / ${g.v} : ${T.goods[m.from].price[1]}))` },
      { id: `${m.v}_get`, label: `${m.name} 한 통의 값`, expr: `round(${m.v}_raw * ${m.up})`, format: '{v}cr' },
      { id: `${m.v}_now`, label: `${m.name} 대신 그냥 팔면`, expr: `max(0, ${m.v}_raw + ${m.need} * ${g.v}_adj)`, format: '{v}cr' },
    ]; }),
    { id: 'craft_best', label: '가장 남는 가공', expr: `max(0, ${MADE.map((m) => `(upg_craft >= ${m.lv} and ${goods[m.from].v} >= ${m.need} ? ${m.v}_get - ${m.v}_now : 0)`).join(', ')})` },
    ...VATS.flatMap((n) => {
      const v = `vat_${n}`, before = VATS.filter((k) => k < n), others = VATS.filter((k) => k !== n);
      return [
        { id: `${v}_src`, label: `${n}번 통 재료`, expr: pick(v, (m) => Q(m.from), '""') }, { id: `${v}_need`, label: `${n}번 통에 드는 수`, expr: pick(v, (m) => m.need, 0) },
        { id: `${v}_have`, label: `${n}번 통에 넣을 수 있는 수`, expr: pick(v, (m) => goods[m.from].v, 0) + before.map((k) => ` - (vat_${k}_ok and vat_${k}_src == ${v}_src ? vat_${k}_need : 0)`).join('') },
        { id: `${v}_same`, label: `${n}번 통이 겹침`, expr: `${v} != ${Q(NONE)} and (${[...others.map((k) => `vat_${k}_on == ${v}`), ...before.map((k) => `(vat_${k}_ok and vat_${k} == ${v})`)].join(' or ')})` },
        { id: `${v}_ok`, label: `${n}번 통에 넣을 수 있음`, expr: `${open(n)} and ${v}_on == ${Q(NONE)} and ${v} != ${Q(NONE)} and upg_craft >= ${pick(v, (m) => m.lv, 9)} and ${v}_have >= ${v}_need and not ${v}_same` },
        { id: `${v}_plan`, label: `${n}번 통 계획`, expr: pick(v, (m) => Q(`${m.from} ${m.need}${goods[m.from].unit} → ${m.name} ${m.out}${m.unit}`), '""') },
        { id: `${v}_get`, label: `${n}번 통에서 나올 값`, expr: pick(v, (m) => `${m.v}_get`, 0) }, { id: `${v}_now`, label: `${n}번 통 것을 그냥 팔면`, expr: pick(v, (m) => `${m.v}_now`, 0) },
        { id: `${v}_say`, label: `${n}번 통`, expr: `not (${open(n)}) ? "${n === 1 ? '시설에서 가공실을 지으면 쓸 수 있다' : `가공실 ${n}단계에서 놓인다`}" : (${v}_on != ${Q(NONE)} ? "🫧 " + (${v} == ${v}_on ? "" : "지금은 " + ${v}_on + ", ") + (${v}_left <= 1 ? "내일 아침에 빈다" : ${v}_left + "밤 뒤에 빈다") : (${v} == ${Q(NONE)} ? "비어 있다" : (${v}_same ? "다른 통과 같다 — 같은 것은 한 통만" : (${v}_have < ${v}_need ? "🔒 " + ${v}_src + " " + max(0, ${v}_have) + "/" + ${v}_need + " — 모자란다" : ${v}_plan + ". 그냥 팔면 " + ${v}_now + "cr · 가공하면 " + ${v}_get + "cr"))))` },
      ];
    }),
    { id: 'craft_can', label: '넣을 수 있는 통', expr: VATS.map((n) => `(vat_${n}_ok ? 1 : 0)`).join(' + ') },
    { id: 'craft_free', label: '빈 통', expr: VATS.map((n) => `(${open(n)} and vat_${n}_on == ${Q(NONE)} ? 1 : 0)`).join(' + ') },
    { id: 'craft_plan', label: '넣을 것', expr: join(VATS.map((n) => [`vat_${n}_ok`, `vat_${n}_plan`])) },
    { id: 'craft_now', label: '가공실', expr: `upg_craft == 0 ? "" : (craft_free == ${VATS.map((n) => `(${open(n)} ? 1 : 0)`).join(' + ')} ? "통이 비어 있다" : ${join(VATS.map((n) => [`vat_${n}_on != ${Q(NONE)}`, `vat_${n}_on + " " + vat_${n}_left + "밤 남음"`]))})` },
    { id: 'craft_say', label: '가공품', expr: join(MADE.map((m) => [`${m.v} > 0`, `${Q(`${m.name} `)} + ${m.v} + ${Q(m.unit)}`])) },
    // 넣고 나면 납품 몫이 모자라지나
    { id: 'craft_short', label: '납품 몫이 모자라짐', expr: `order_left > 0 and order_stock >= order_left and order_stock - (${VATS.map((n) => `(vat_${n}_ok and vat_${n}_src == order_good ? vat_${n}_need : 0)`).join(' + ')}) < order_left` },
  ];

  const actions = [
    {
      id: 'craft_go', label: '🧀 가공통에 넣기', mode: 'oneshot', instant: true, when: 'craft_can > 0',
      inject: `[가공실] 통에 넣었다 — {craft_did}. ${{ 6: '엿새' }[C.nights] || `${C.nights}일`} 뒤에 꺼낸다.`,
      effects: [{ set: 'craft_did', expr: 'craft_plan' }, ...VATS.flatMap((n) => { const v = `vat_${n}`; return [
        { set: 'craft_put', expr: `${v}_ok ? ${v}_need : 0` }, { set: 'craft_cut', expr: `craft_put > 0 ? ${pick(v, (m) => `${m.v}_raw`, 0)} : 0` }, { set: `${v}_val`, expr: `craft_put > 0 ? ${v}_get : ${v}_val` },
        ...Object.entries(goods).flatMap(([j, g]) => [{ set: g.val, expr: `${v}_src == ${Q(j)} ? max(0, ${g.val} - craft_cut) : ${g.val}` }, { set: g.v, expr: `${v}_src == ${Q(j)} ? ${g.v} - craft_put : ${g.v}` }]),
        { set: `${v}_left`, expr: `craft_put > 0 ? ${C.nights} : ${v}_left` }, { set: `${v}_on`, expr: `craft_put > 0 ? ${v} : ${v}_on` },
      ]; })],
    },
    {
      id: 'sell_craft', label: '🧀 가공품 출하', mode: 'oneshot', instant: true, when: `${SUN} and craft_val > 0`,
      inject: '[장터] 가공실에서 만든 것을 내다 팔았다 — {craft_did}. 값은 장부에 들어왔다.',
      effects: [{ set: 'craft_did', expr: 'craft_say' }, ...promoPlus('craft_val'), { set: 'wk_craft', expr: 'wk_craft + craft_val' }, { set: 'credits', expr: 'credits + craft_val + promo_n' }, { set: 'craft_val', expr: '0' }, ...MADE.map((m) => ({ set: m.v, expr: '0' }))],
    },
  ];

  // 하루 마감 — 통마다 한 밤. 다 된 통은 비우고 가공품으로 옮긴다
  const done = (n) => `vat_${n}_on != ${Q(NONE)} and vat_${n}_left == 0`;
  const NIGHT = [
    ...VATS.map((n) => ({ set: `vat_${n}_left`, expr: `max(vat_${n}_left - 1, 0)` })),
    { set: 'craft_out', expr: join(VATS.map((n) => [done(n), pick(`vat_${n}_on`, (m) => Q(`${m.name} ${m.out}${m.unit}`), '""')])) },
    ...MADE.flatMap((m) => { const n = VATS.map((k) => `(${done(k)} and vat_${k}_on == ${Q(m.name)} ? 1 : 0)`).join(' + '); return [{ set: `${m.v}_ok`, expr: `${m.v}_ok or (${n}) > 0` }, { set: m.v, expr: `${m.v} + (${n}) * ${m.out}` }]; }),
    { set: 'craft_val', expr: `craft_val + ${VATS.map((n) => `(${done(n)} ? vat_${n}_val : 0)`).join(' + ')}` }, { set: 'craft_n', expr: `craft_n + ${VATS.map((n) => `(${done(n)} ? 1 : 0)`).join(' + ')}` },
    ...VATS.map((n) => ({ set: `vat_${n}_on`, expr: `vat_${n}_left == 0 ? ${Q(NONE)} : vat_${n}_on` })),
  ];

  // 통 셋 — 재운 만큼 차오른다. 물빛은 물건마다(skin.js의 ct-*)
  const VATS_TPL = `<div class="sct-bds"><div class="ct-row">${VATS.map((n) => { const v = `vat_${n}`, on = `${v}_on != ${Q(NONE)}`; return `<div class="ct-vat {${open(n)} ? (${on} ? "ct-busy" : "") : "ct-off"}"><div class="ct-jar"><i class="{${pick(`${v}_on`, (m) => Q(`ct-${m.v.slice(5)}`), '""')}}" style="height:{${on} ? round(16 + 74 * (${C.nights} - ${v}_left) / ${C.nights}) : 0}%"></i><b>{${pick(`${v}_on`, (m) => Q(m.icon), '""')}}</b></div>`
    + `<div><small>${n}번 통</small><strong>{${open(n)} ? (${on} ? ${v}_on : "비어 있다") : "🔒"}</strong><span>{${open(n)} ? (${on} ? (${v}_left <= 1 ? "내일 아침에 나온다" : ${v}_left + "밤 남음") : "") : "${n === 1 ? '가공실을 지으면' : `가공실 ${n}단계부터`}"}</span><em>{${on} ? ${v}_val + "cr" : ""}</em></div></div>`; }).join('')}</div></div>`;
  const levelOf = (lv) => `${lv}단계 가공품 — 든 값의 ${MADE.find((m) => m.lv === lv).up}배`;
  const choice = (m, n) => { const g = goods[m.from], lv = Math.max(m.lv, n); return { group: levelOf(m.lv), when: open(lv), lock: `가공실 ${lv}단계부터 · ${m.from} ${m.need}${g.unit} → ${m.out}${m.unit}`,
    note: `{craft_best > 0 and ${m.v}_get - ${m.v}_now == craft_best and ${g.v} >= ${m.need} ? "★ " : ""}${m.from} ${m.need}${g.unit}{${g.v} < ${m.need} ? " (지금 " + ${g.v} + ")" : ""} → ${m.out}${m.unit}. 그냥 팔면 {${m.v}_now}cr · 가공하면 {${m.v}_get}cr` }; };
  const tab = {
    id: 'craft', label: '가공실', icon: '🧀', view: 'board', top: true, template: VATS_TPL, badge: `${SUN} ? craft_can : 0`, sub: '{upg_craft == 0 ? "생산품으로 더 비싼 것을 만든다" : craft_now + (craft_say != "" ? " / 다 된 것 " + craft_say : "")}',
    note: `생산품을 통에 넣어 두면 ${C.nights}밤 뒤에 가공품이 되고, 일요일 장터에서 판다. 일요일이나 월요일에 넣으면 그 주 일요일에 맞는다. 값은 넣을 때의 등급대로 정해지고 시세를 안 탄다 — 시세가 내린 품목일수록 넣는 쪽이 이득이다. ★ = 지금 가장 남는 것.`,
    slots: VATS.map((n) => ({ var: `vat_${n}`, label: `${n}번 통`, say: `{vat_${n}_say}`, bad: `${open(n)} and vat_${n}_on == ${Q(NONE)} and vat_${n} != ${Q(NONE)} and not vat_${n}_ok`, choices: Object.fromEntries(MADE.map((m) => [m.name, choice(m, n)])) })),
    actions: ['craft_go'],
    actionInfo: { craft_go: { title: '🧀 가공실에 넣기', note: '{upg_craft == 0 ? "🔧 시설에서 가공실을 지으면 첫 통이 놓인다" : (craft_can > 0 ? craft_plan + ". 넣으면 못 뺀다" + (craft_short ? " · ⚠ 넣으면 납품 몫이 모자라진다" : "") : (craft_free == 0 ? "통이 모두 돌아가고 있다" : "위에서 통마다 만들 것을 고른다"))}', button: `{craft_can > 0 ? craft_can + "통 넣기" : (upg_craft > 0 and craft_free == 0 ? "돌아가는 중" : "넣을 것 없음")}` } },
  };
  const sellInfo = { title: '가공품 출하', note: `{craft_val > 0 ? craft_say + " — " + craft_val + "cr" + ${promoSay('craft_val')} + ". 시세를 안 탄다" : "가공실에서 만든 것이 여기로 온다"}`, button: `{craft_val <= 0 ? "재고 없음" : (${SUN} ? "출하하기" : "일요일에 출하")}`, showWhen: 'upg_craft > 0' };
  const todo = [
    { when: `${SUN} and craft_val > 0`, text: '가공품이 다 됐다 — {craft_say}, {craft_val}cr', tab: 'shop', tone: 'ok' },
    { when: `(${SUN} or weekday == "월") and craft_can > 0`, text: '가공통에 넣을 수 있다 — {craft_plan}', tab: 'craft', tone: 'ok' },
    { when: `${SUN} and craft_free > 0 and craft_can == 0 and craft_best > 0`, text: '가공통 {craft_free}개가 비었다 — 만들 것 고르기', tab: 'craft', tone: 'ok' },
  ];
  // 다 된 아침 — 쪽지 한 장 (papers)
  const paper = { id: 'craft_out', look: 'memo', when: 'craft_out != ""', key: 'craft_n', title: '{craft_out}', sub: '가공실에서 나왔다 · 일요일 장터에서 판다', icon: '🧀' };
  return { vars, derived, actions, NIGHT, tab, todo, paper, sellInfo,
    works: `통 ${C.vats.slice(1).join('/')}개. ${[1, 2].map((lv) => `${lv}단계 ${MADE.filter((m) => m.lv === lv).map((m) => m.name).join(' · ')}`).join(' / ')}`,
    built: ['생산실 옆 빈 방을 가공실로 꾸미고 통 하나를 들였다', `가공통을 둘로 늘리고 ${MADE.filter((m) => m.lv === 2).map((m) => m.name).join(' · ')}도 만들 수 있게 됐다`, '가공통을 셋으로 늘렸다'],
    line: '{upg_craft > 0 ? " · 가공실 " + craft_now : ""}', stock: '{craft_say != "" ? " / 가공품: " + craft_say : ""}{craft_out != "" ? " / 오늘 아침 가공실에서 나온 것: " + craft_out : ""}' };
}

module.exports = { buildCraft, MADE, VATS, join };
