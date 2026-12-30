'use strict';
// 💍 서약 — 상애를 다시 가득 채운 사람에게 반지를 건넨다. schema.js가 부른다. 설계: docs/design-바이오로이드-서약.md, 숫자는 numbers.js의 vow
//
// - 인연(bond.js)의 다섯 단계는 그대로 둔다. 서약은 여섯째 단계가 아니라 상애 위에 얹는 표시(<id>_vow)다 — 단계로 만들면 엔진이 반지가 없어도 「할 이야기가 있는 눈치」를 답마다 붙이고, 못 하는 까닭을 단추에 적을 수 없다.
// - 데이트(date.js) · 같이 일하기(work.js)와 같은 틀: 태블릿에서 걸고 → 다음 입력이 그 장면이다. 반지는 [서약] 탭에서 맞추면 이튿날 아침 택배로 온다(shop.js가 옮긴다).
// - 자리는 지금 있는 곳이다. 그 사람과 데이트하는 중에 건네면 그곳이 서약의 자리가 된다.
// - 서약한 날 밤에는 그 사람이 방문을 두드린다 — date.js의 끼어들기를 그대로 쓴다(굴리는 대신 정해 둔다). 상애라 아침도 같이 맞는다.
// - 사람마다의 글은 인물/<이름>.js의 vow. 안 적은 사람은 아래 PLAIN을 쓴다. 무슨 일이 있는지만 적는다 — 대사와 매니저의 반응은 적지 않는다.
const T = require('./numbers'), TOWN = require('./village'), { LAST } = require('./bond'), { aboard } = require('./voyage'), { told } = require('./paper');
const V = T.vow, B = T.bond, Q = JSON.stringify, EMPTY = '비움', NAME = '서약';
const batchim = (s) => (s.charCodeAt(s.length - 1) - 0xac00) % 28 > 0, wa = (s) => s + (batchim(s) ? '과' : '와'), iga = (s) => s + (batchim(s) ? '이' : '가'), eun = (s) => s + (batchim(s) ? '은' : '는');
const RING = { v: 'ring', icon: '💍', name: '서약 반지', cost: V.ring, keep: V.keep, it: 'it_ring', way: 'way_ring' };
// 한 장짜리 실내 그림 — 증서의 사진 배경을 고를 때 쓴다. tycoon-vars.js의 BG_ONE과 같아야 한다(시험이 견준다)
const ONE = ['bath', 'boiler', 'coop', 'garage', 'kitchen', 'lounge', 'production', 'warehouse'];
const PLAIN = (p) => ({ scene: `${eun(p.name)} 상자 속의 반지를 한참 내려다본다. 말을 고르다 그만두고 왼손을 내민다. 반지가 끼워지는 동안 눈을 떼지 못한다.`, wear: '손이 빌 때마다 반지를 만지작거린다' });

/** @param h { people, int, Q1, SUN, places 정제소 장소 → 배경 낱말(schema.js의 LOCATION_BG), shown 장소 → [때, 그때의 그림](행성 축제) } */
function buildVow({ people, int, Q1, SUN, places, shown = {} }) {
  const text = (id, label) => ({ id, label, type: 'text', init: '', ...Q1 }), bool = (id, label) => ({ id, label, type: 'bool', init: false, ...Q1 }), set = (id, expr) => ({ set: id, expr: String(expr) });
  const by = (x, rows, other) => rows.reduceRight((rest, [name, e]) => `(${x} == ${Q(name)} ? ${e} : ${rest})`, String(other)), who = (x, f, other = '""') => by(x, people.map((p) => [p.name, f(p)]), other);
  const of = (p) => ({ ...PLAIN(p), ...(p.vow || {}) });
  const well = (p) => `${p.id}_down == 0 and not ${p.id}_tank`, cand = (p) => `(${p.id}_in and ${p.id}_bond >= ${LAST} and not ${p.id}_vow)`, full = (p) => `(${cand(p)} and ${p.id}_int >= ${B.top})`;
  /** 맞는 사람만 이어 적는다 — say(p) = 그 사람의 글(식), sep = 사이에 넣을 것 */
  const list = (f, say = (p) => Q(p.name), sep = ' · ') => people.map((p, i) => `(${f(p)} ? ${i ? `(${people.slice(0, i).map(f).join(' or ')} ? ${Q(sep)} : "") + ` : ''}${say(p)} : "")`).join(' + ');
  const worn = (p) => `(${p.id}_in and ${p.id}_vow and vow_on != ${Q(p.name)})`;   // 오늘 서약한 사람은 [서약의 자리] · [서약한 날]이 말한다

  const vars = [
    int(RING.it, RING.name, 0, 0, V.keep, { format: '{v}개', ...Q1 }), int(RING.way, `${RING.name}(오는 중)`, 0, 0, V.keep, Q1),
    { id: 'vow_who', label: '반지를 건넬 사람', type: 'enum', enum: [EMPTY, ...people.map((p) => p.name)], init: EMPTY, ...Q1 },
    text('vow_on', '오늘 서약한 사람'), text('vow_at', '서약한 곳'), bool('vow_new', '서약의 첫 장면'),
  ];
  const personVars = (p) => [bool(`${p.id}_vow`, `${p.name} 서약`), text(`${p.id}_vday`, `${p.name} 서약한 날`)];

  const derived = [
    { id: 'vow_n', label: '서약한 사람 수', expr: people.map((p) => `(${p.id}_vow ? 1 : 0)`).join(' + '), format: '{v}명' },
    { id: 'vow_cand', label: '상애이고 아직 서약하지 않은 사람 수', expr: people.map((p) => `(${cand(p)} ? 1 : 0)`).join(' + ') },
    { id: 'vow_full', label: '반지를 건넬 수 있는 사람', expr: list(full) },
    { id: 'vow_names', label: '반지를 나눈 사람', expr: list((p) => `(${p.id}_in and ${p.id}_vow)`) },
    { id: 'vow_lines', label: '반지를 낀 뒤의 모습', expr: list(worn, (p) => Q(`${p.name} — ${of(p).wear}`), ' / ') },
    { id: 'vow_bg', label: '서약한 곳의 그림', expr: by('vow_at', [...Object.entries(places).map(([name, w]) => { const day = Q(ONE.includes(w) ? `bg.${w}` : `bg.${w}.day.clear`); return [name, shown[name] ? `(${shown[name][0]} ? ${Q(shown[name][1])} : ${day})` : day]; }), ...TOWN.LIST.map((p) => [p.name, Q(`bg.${p.w}.day.clear`)])], Q('bg.lounge')) },
    // 못 건네는 까닭 — 비어 있으면 건넬 수 있다. 앞의 것은 고른 사람의 사정, 뒤의 것은 지금 자리의 사정
    { id: 'vow_block', label: '그 사람에게 못 건네는 까닭', expr: who('vow_who', (p) => `(not ${p.id}_in ? "아직 없는 식구다" : (${p.id}_vow ? "이미 반지를 나눈 사이다" : (${p.id}_bond < ${LAST} ? "상애부터 건넬 수 있다 — 지금은 " + bond_${p.id} : (${p.id}_int < ${B.top} ? "마음이 아직 다 차지 않았다 — " + ${p.id}_int + " / ${B.top}" : (not (${well(p)}) ? "쉬어야 한다" : "")))))`) },
    { id: 'vow_why', label: '반지를 못 건네는 까닭', expr: [
      ['vow_on != ""', '"오늘은 이미 서약했다"'], [`vow_who == ${Q(EMPTY)}`, '"누구에게 건넬지 고른다"'], ['vow_block != ""', 'vow_block'],
      [`${RING.it} <= 0`, `(${RING.way} > 0 ? (snow_late ? "반지가 오는 중이다 — 눈에 막힌 길이 열리면 온다" : "반지가 오는 중이다 — 내일 아침에 온다") : "반지가 없다 — 먼저 서약 반지를 맞춘다")`],
      ['cast_on', '"방송 중이다"'], ['bond_ask != ""', '"다음 입력은 " + bond_ask + "의 이야기다"'], ['date_on != "" and date_on != vow_who', '"다른 사람과 데이트 중이다"'], [`vy_on != "" and not ${aboard('vow_who')}`, '"다른 사람과 여행 중이다"'],
      ['night_on != "" and night_on != vow_who', '"방에 다른 사람이 와 있다"'], ['pair_on != "" and pair_on != vow_who', '"다른 사람과 일하는 중이다"'], ['party_pic != "" and location == "휴게실"', '"파티 중이다"'],
    ].reduceRight((rest, [when, say]) => `(${when} ? ${say} : ${rest})`, '""') },
  ];

  const go = {
    id: 'vow_go', label: '💍 반지 건네기', mode: 'oneshot', when: 'vow_why == ""',
    inject: '[서약] 매니저가 품에 넣어 온 작은 상자를 꺼냈다 — 누구에게 건네는지와 그 사람이 어떻게 받는지는 [서약의 자리]에 적힌 대로다. 상자를 꺼내는 데서 시작한다.',
    effects: [
      set(RING.it, `${RING.it} - 1`),
      ...people.flatMap((p) => { const me = `vow_who == ${Q(p.name)}`; return [set(`${p.id}_vow`, `${p.id}_vow or ${me}`), set(`${p.id}_vday`, `${me} ? year + "-" + month + "-" + dom : ${p.id}_vday`), set(`${p.id}_mood`, `${me} ? min(100, ${p.id}_mood + ${V.mood}) : ${p.id}_mood`)]; }),
      set('vow_on', 'vow_who'), set('vow_at', 'location'), set('vow_new', 'true'), told('vow', 'vow_who'),   // 다음 월요일 신문에 실린다(paper.js)
      // 그날 밤 — 그 사람이 방문을 두드린다(date.js의 끼어들기가 읽는다). 벌써 방에 와 있는 밤이면 다시 두드리지 않는다
      set('visit_kind', 'night_on == "" ? 2 : 0'), set('visit_who', 'night_on == "" ? vow_who : ""'), set('visit_no', 'rand(1, 2)'),
      set('vow_who', Q(EMPTY)),
    ],
  };
  const events = [{ id: 'vow_seen', when: 'vow_new', effects: [set('vow_new', 'false')] }];   // 그 사람의 글은 첫 장면에서만

  const directives = [
    { id: 'vowing', when: 'vow_on != ""',
      text: `{vow_new ? ${who('vow_on', (p) => Q(`[서약의 자리] 매니저가 ${p.name}에게 서약 반지를 건넨다 — 앞으로의 날을 곁에서 함께 보내자는 약속이다. ${of(p).scene} 반지는 ${p.name}의 왼손 약지에 끼워진다. 서약의 말은 유저가 정한다 — 매니저의 말과 속마음은 대신 쓰지 않는다. 다른 식구가 곁에 있었다면 둘만 남은 뒤의 일이다.`))} : ${who('vow_on', (p) => Q(`[서약한 날] 오늘 매니저와 ${iga(p.name)} 반지를 나누고 서약했다. ${p.name}의 왼손 약지에 그 반지가 있다. 아직 그날이다.`))}}` },
    { id: 'vowed', when: 'vow_lines != ""', text: '[서약] 매니저와 반지를 나눈 사람이다 — 왼손 약지에 그 반지가 있다. 가끔 보이는 버릇(답마다 쓰지 않는다): {vow_lines}' },   // 버릇을 답마다 되풀이하지 않게
  ];

  /** 하루 마감 — 기념일 밤의 기분, 그리고 오늘의 서약을 접는다. 반지는 shop.js가 아침에 보관함으로 옮긴다 */
  const NIGHT = [
    ...people.map((p) => set(`${p.id}_mood`, `${p.id}_in and ${p.id}_vow and (has(day_ids, ${Q(`vow_${p.id}`)}) or has(day_ids, ${Q(`v100_${p.id}`)})) ? min(100, ${p.id}_mood + ${V.day}) : ${p.id}_mood`)),
    set('vow_on', '""'), set('vow_at', '""'), set('vow_new', 'false'),
  ];

  // 📅 달력 — 서약한 날이 적히고, 100일과 해마다 돌아오는 날이 뜬다(days.js가 싣는다)
  const marks = people.flatMap((p) => { const on = `${p.id}_vday`, when = `${p.id}_in and ${p.id}_vow`, perks = [`그날 밤 ${p.name} 기분 +${V.day}`]; return [
    { id: `vow_${p.id}`, icon: RING.icon, label: `${p.name} 서약 기념일`, called: `${wa(p.name)} 서약한 날`, kind: 'small', on, first: `${wa(p.name)} 서약`, when, note: '반지를 나눈 지 {n}년', tell: `${wa(p.name)} 반지를 나눈 지 {n}년째 되는 날이다`, perks },
    { id: `v100_${p.id}`, icon: RING.icon, label: `${p.name} 서약 100일`, called: `${wa(p.name)} 서약한 지 100일`, kind: 'small', on, plus: 100, when, note: '반지를 나눈 지 100일', tell: `${wa(p.name)} 반지를 나눈 지 100일이다`, perks },
  ]; });

  // 🧾 서약 증서 — 건넨 그 답에 한 장. 사진은 그 사람과 그 자리
  const paper = {
    id: 'vow_cert', look: 'cert', after: ['vow_go'], title: '서약 증서', sub: '{year}년 {month}월 {dom}일 · {vow_at}',
    text: '섹터 7 정제소의 매니저와', amount: '{vow_on}', more: '두 사람은 오늘 반지를 나누고, 좋은 날에도 고된 날에도 서로의 곁에 있기로 서약한다.', sign: '증인 · 정제소 식구 일동', seal: NAME, stamp: [{ text: NAME }],
    photo: { bg: '{vow_bg}', note: '반지를 나눈 날', people: people.filter((p) => p.eyes).map((p) => { const [no, [x, y]] = Object.entries(p.eyes).at(-1); return { img: `${p.key}.${p.outfit}.smile.${no}`, x, y, when: `vow_on == ${Q(p.name)}` }; }) },
  };

  const lockOf = (p) => `{not ${p.id}_in ? "아직 없는 식구" : (${p.id}_vow ? "💍 반지를 나눈 사이" : "상애부터 — 지금은 " + bond_${p.id})}`;
  const tab = {
    id: 'vow', under: 'bonds', label: NAME, icon: RING.icon, view: 'board', badge: `vow_full != "" and ${RING.it} > 0 and vow_on == "" ? 1 : 0`,
    note: `상애의 마음을 다시 가득 채운 사람에게 반지를 건네면 서약한다. 한 사람에 반지 하나. 서약한 사람은 만드는 일을 맡은 날 상급 확률이 ${V.hi}%p 오르고, 서약한 날 밤에는 방문을 두드린다. 둘이서 나들이하는 중에 건네면 그곳이 서약의 자리가 된다.`,
    slots: [{ var: 'vow_who', label: '반지를 건넬 사람', keep: true, bad: `vow_who != ${Q(EMPTY)} and vow_block != ""`,
      say: `{vow_who == ${Q(EMPTY)} ? (vow_full != "" ? "마음이 가득 찬 사람 · " + vow_full : "상애를 가득 채운 사람에게") : (vow_block != "" ? vow_block : "마음이 가득 찼다")}`,
      choices: Object.fromEntries(people.map((p) => [p.name, { note: `상애 · 친밀도 {${p.id}_int} / ${B.top}{${p.id}_int >= ${B.top} ? " · 💗 마음이 가득 찼다" : ""}`, when: cand(p), lock: lockOf(p) }])) }],
    items: [{ var: RING.way, label: RING.name, icon: RING.icon, cost: V.ring, max: V.keep, button: '맞추기', tally: 'wk_gift',
      requires: `vow_cand > ${RING.it} + ${RING.way} and ${RING.it} + ${RING.way} < ${V.keep}`, requiresLabel: '상애가 된 식구 한 사람에 하나씩만 맞춘다',
      note: `치수를 적어 주문한다. 이튿날 아침 택배로 온다{${RING.it} > 0 ? " · 가진 것 " + ${RING.it} + "개" : ""}{${RING.way} > 0 ? " · 오는 중 " + ${RING.way} + "개" : ""}` }],
    actions: ['vow_go'],
    actionInfo: { vow_go: { title: `💍 {vow_who == ${Q(EMPTY)} ? "반지 건네기" : vow_who + "에게"}`, button: '반지 건네기',
      note: `{vow_why != "" ? vow_why : "다음 입력에 반지를 건넨다 — " + location + "에서. 건넨 반지는 물릴 수 없다"}` } },
    template: `<div class="sct-bds"><div class="sct-bd"><h4>💍 반지를 나눈 사이</h4><b class="sct-led {vow_n > 0 ? "sct-c-warn" : "sct-c-dim"}">{vow_n > 0 ? vow_names : "아직 없다"}</b><p>서약한 날은 달력에 적힌다. 100일째와 해마다 돌아오는 그날 밤에는 그 사람의 기분이 ${V.day} 오른다.</p></div></div>`,
  };
  const todo = [
    { when: `vow_full != "" and ${RING.it} > 0 and vow_on == ""`, text: '💍 반지가 있다 — {vow_full}에게 건넬 수 있다', tab: 'vow', tone: 'ok' },
    // 반지가 없을 때의 귀띔은 일요일에만 — 서약하지 않기로 한 사람이 있으면 날마다 뜨는 줄이 된다
    { when: `${SUN} and vow_full != "" and ${RING.it} + ${RING.way} == 0`, text: '💍 {vow_full} — 상애의 마음이 가득 찼다. 반지를 건네면 서약한다', tab: 'vow', tone: 'ok' },
  ];

  return {
    vars, personVars, derived, actions: [go], events, directives, NIGHT, marks, paper, tab, todo, shelf: RING,
    /** 서약한 사람의 상급 확률(%p) — schema.js가 더한다 */
    hi: (p) => `(${p.id}_vow ? ${V.hi} : 0)`,
    /** 현황과 상태창의 「사이」 — 서약한 사람은 단계 이름 대신 서약 */
    tie: (p, rest) => `(${p.id}_vow ? ${Q(NAME)} : ${rest})`,
  };
}

module.exports = { buildVow, RING, PLAIN, ONE, NAME };
