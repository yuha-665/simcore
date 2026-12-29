'use strict';
// 🎂 생일과 100일의 저녁 — 케이크 · 파티 · 사진. schema.js가 부른다. 날짜는 days.js의 달력, 숫자는 numbers.js의 year.party. 설계: docs/design-달력.md의 「생일의 저녁」
//
// - 아침에 알리고(그래서 빨리 가기가 선다) 저녁에 고르는 자리가 뜬다. 그 전에 하루 마감을 누르면 파티부터 온다(끼어들기) — 파티를 마치고 다시 누르면 잔다.
// - 식구 생일은 깨어난 지 한 해 뒤라 좀처럼 안 온다 — 100일도 같은 자리로 축하한다. 나이나 돌 이야기는 쓰지 않는다(days.js).
// - 내 생일은 식구들이 연다. 저녁까지 다들 모르는 척하고, 유저가 휴게실 문을 열어야 시작한다.
// - 내 생일에는 식구마다 손편지를 쓴다(papers의 letter, 심코어 v1.73.0). 글은 메인 AI가 그동안 있었던 일로 쓰고, 태블릿 [편지함]에 남는다.
// - 주인공은 열릴 때 적어 둔다(party_on) — 고르기 전에 날이 바뀌어도 다른 사람에게 안 간다.
// - 고르지 않고 자 버리면 그날 밤으로 끝낸다: 식구 파티는 말로만 축하한 것이 되고, 내 생일이면 하루 마감에 끼어들어 끌고 들어간다. 고르는 카드는 봇이 거둘 수 없어 몇 턴 더 남으니, 그동안은 이미 지나갔다고 적고 아무것도 안 준다(OPEN).
const T = require('./numbers'), { join } = require('./craft');
const Q = JSON.stringify, P = T.year.party, CAKE = { ...T.shop.cake, it: `it_${T.shop.cake.v}`, way: `way_${T.shop.cake.v}` };
const iga = (name) => name + ((name.charCodeAt(name.length - 1) - 0xac00) % 28 > 0 ? '이' : '가');

/** @param h { people, int, Q1 } */
function buildBirth({ people, int, Q1 }) {
  const text = (id, label) => ({ id, label, type: 'text', init: '', ...Q1 }), birth = (p) => `${p.name}의 생일`, hundred = (p) => `${iga(p.name)} 식구가 된 지 100일`;   // 달력의 called와 같은 말(days.js)
  const vars = [
    int(CAKE.it, CAKE.name, 0, 0, CAKE.keep, { format: '{v}개', ...Q1 }), int(CAKE.way, `${CAKE.name}(오는 중)`, 0, 0, CAKE.keep, Q1),
    text('party_day', '파티를 연 날'), text('dawn_day', '생일을 알린 날'), { id: 'party_call', label: '휴게실로 부름', type: 'bool', init: false, ...Q1 }, text('party_on', '파티의 주인공'), text('party_why', '파티를 여는 까닭'), text('party_pic', '파티 사진'),
    // party_over 무엇을 차릴지 정해졌다, party_fresh 정해졌는데 그 글이 아직 안 나왔다 — 안 골라 저절로 흘러가면 응답 뒤에 정해지고, 고른 것은 그 응답에서 바로 걷힌다(onTurn)
    ...[['party_over', '파티에서 고르기가 끝남'], ['party_fresh', '파티의 글이 아직임']].map(([id, label]) => ({ id, label, type: 'bool', init: false, ...Q1 })), int('cakes', '촛불을 켠 생일', 0, 0, 999, Q1),
  ];
  const derived = [
    { id: 'crew_say', label: '식구 이름', expr: join(people.map((p) => [`${p.id}_in`, Q(p.name)])) },
    { id: 'today_key', label: '오늘(표)', expr: '"" + year + "-" + month + "-" + dom' },
    { id: 'party_name', label: '오늘 축하할 일', expr: join(people.flatMap((p) => [[`has(day_ids, ${Q(`birth_${p.id}`)})`, Q(birth(p))], [`has(day_ids, ${Q(`d100_${p.id}`)})`, Q(hundred(p))]])) },
    { id: 'party_star', label: '오늘의 주인공', expr: join(people.map((p) => [`${p.id}_bday`, Q(p.name)])) },
    { id: 'party_due', label: '열 파티가 있음', expr: 'party_star != "" and party_day != today_key' },
    { id: 'my_due', label: '내 생일 파티가 남음', expr: 'has(day_ids, "my_day") and my_seen != year' },
    { id: 'party_at', label: '정제소에 있음', expr: 'not away and not cast_on and date_on == "" and location != "진입로"' },
    { id: 'cake_soon', label: '이레 안에 축하할 식구', expr: join(people.map((p) => [`has(day_soon, ${Q(birth(p))}) or has(day_soon, ${Q(hundred(p))})`, Q(p.name)])) },
  ];
  const star = (p) => `(${p.id}_in and has(party_on, ${Q(p.name)}))`, add = (v, n) => `clamp(${v} + ${n}, 0, 100)`;
  const cheer = (all, more) => people.flatMap((p) => [
    { set: `${p.id}_mood`, expr: `${p.id}_in ? ${add(`${p.id}_mood`, more ? `${all} + (${star(p)} ? ${more.mood} : 0)` : all)} : ${p.id}_mood` },
    ...(more ? [{ set: `${p.id}_int`, expr: `${star(p)} ? min(${p.id}_int + ${more.int}, ${T.bond.top}) : ${p.id}_int` }] : []),
  ]);
  const OPEN = '(party_on != "" and not party_over)', open = (yes, no) => `(${OPEN} ? ${yes} : ${no})`, set = (id, expr) => ({ set: id, expr: String(expr) });
  const room = set('location', open('"휴게실"', 'location')), snap = set('party_pic', open('party_why', 'party_pic')), DONE = [set('party_fresh', open('true', 'party_fresh')), set('party_over', 'true')], ours = (when = OPEN) => set('it_cake', `${when} ? min(it_cake + 1, ${T.shop.keep}) : it_cake`);
  const MINE = [...cheer(open(T.year.mine, 0)), ours(), room, snap, ...DONE], DRAG = '참다못한 식구들이 휴게실 문을 벌컥 열고 뛰어나와 매니저를 끌고 들어간다 — 몰래 구운 케이크에 촛불이 켜져 있다. 사람마다 그 사람다운 축하를 하고, 밤새 쓴 손편지를 한 사람씩 건넨다. 촛불을 끌지, 무엇을 빌지는 유저에게 맡긴다.';
  const say = (x) => `주인공 기분 +${x.star.mood + x.all} · 친밀도 +${x.star.int} · 모두 기분 +${x.all}`;
  const events = [
    { id: 'birth_dawn', when: '(party_due or my_due) and dawn_day != today_key and hour >= 5 and hour < 17', effects: [{ set: 'dawn_day', expr: 'today_key' }],
      notify: '{party_due ? "오늘은 " + party_name + "이다 — 저녁에 휴게실에 다 같이 모이기로 했다. " : ""}{my_due ? "오늘은 매니저의 생일이다. 그런데 식구들은 아침부터 서로 눈짓만 하고 아무도 그 말을 꺼내지 않는다 — 저녁에 몰래 여는 자리가 있어서다. 수상한 티는 내되 그때까지는 끝까지 모르는 척한다." : ""}' },
    { id: 'my_day', when: 'my_due and (party_call or (hour >= ' + P.from + ' and party_at))', timeout: 2, effects: [{ set: 'my_seen', expr: 'year' }, { set: 'party_on', expr: '"매니저"' }, { set: 'party_why', expr: '"매니저의 생일"' }, set('party_over', 'false')],
      notify: '휴게실의 불이 꺼져 있는데, 안에서 누가 웃음을 참는 소리가 난다.',
      // 어느 쪽을 골라도 파티는 열린다 — 축하받는 법만 다르다
      choices: [{ label: `🎉 휴게실 문을 연다 (모두 기분 +${T.year.mine} · 케이크)`, when: OPEN, effects: MINE,
        inject: '[생일 파티] 문을 열자 불이 켜지고 식구들이 매니저를 맞는다 — 몰래 구운 케이크에 촛불이 켜져 있다. 사람마다 그 사람다운 축하를 하고, 밤새 쓴 손편지를 한 사람씩 건넨다. 촛불을 끌지, 무엇을 빌지는 유저에게 맡긴다.' },
      { label: `{${open(Q(`🤫 못 들은 척 그냥 지나간다 (모두 기분 +${T.year.mine} · 케이크)`), '"🎂 내 생일 파티는 벌써 열렸다"')}}`, effects: MINE, inject: `{${open(Q(`[생일 파티] 매니저가 못 들은 척 지나가자, ${DRAG}`), '""')}}` }] },
    { id: 'party', when: 'party_due and not my_due and (party_call or (hour >= ' + P.from + ' and party_at))', timeout: 3, effects: [{ set: 'party_day', expr: 'today_key' }, { set: 'party_on', expr: 'party_star' }, { set: 'party_why', expr: 'party_name' }, set('party_over', 'false')],
      notify: '저녁, 휴게실에 식구들이 모였다. 오늘은 {party_name} — 주인공은 {party_star}.',
      choices: [
        { label: `🎂 생일 케이크에 촛불을 켠다 (${say(P.cake)})`, when: `${OPEN} and ${CAKE.it} > 0`, effects: [{ set: CAKE.it, expr: `${CAKE.it} - 1` }, { set: 'cakes', expr: 'cakes + 1' }, ...cheer(P.cake.all, P.cake.star), room, snap, ...DONE],
          inject: '[생일 파티] 매니저가 주문해 둔 생일 케이크를 내오고, 불을 끄고 촛불을 켰다 — {party_why}이다. 주인공({party_on})이 촛불을 끄는 순간을 그려라. 무엇을 빌었는지는 그 사람답게, 끝내 말해 주지 않아도 된다. 식구들도 한마디씩 한다.' },
        { label: `🍲 케이크 없이 저녁상을 차린다 (${P.table.cost}cr · ${say(P.table)})`, when: `${OPEN} and credits >= ${P.table.cost}`, effects: [{ set: 'credits', expr: `credits - ${P.table.cost}` }, { set: 'wk_gift', expr: `wk_gift + ${P.table.cost}` }, ...cheer(P.table.all, P.table.star), room, snap, ...DONE],
          inject: '[생일 파티] 케이크는 없지만 상을 넉넉히 차렸다 — {party_why}이다. 주인공({party_on})이 좋아하는 것이 상에 오르고, 다 같이 둘러앉아 축하한다.' },
        { label: `{${open(Q(`🙂 둘러앉아 말로만 축하한다 (모두 기분 +${P.word})`), '"🙂 그날 저녁은 말로만 축하하고 지나갔다"')}}`, effects: [...cheer(open(P.word, 0)), room, ...DONE], inject: `{${open('"[생일 파티] 차린 것은 없어도 다 같이 둘러앉아 축하했다 — " + party_why + "이다. 조촐한 자리다."', '""')}}` },
      ] },
  ];
  // 하루 마감을 먼저 눌렀다 — 저녁으로 가서 휴게실로 부른다. 한 번만(다른 고르는 일이 걸려 있으면 다시 눌러 잘 수 있게)
  // 뒤의 둘: 저절로 흘러간 파티의 글이 아직 안 나왔다 — 잠과 한 답에 겹치지 않게 그 글부터(글은 통지로 간다). 내 생일의 문 앞에서 고르지 않고 자려 한다 — 한 해 한 번뿐인 사진과 손편지를 놓치지 않게 끌고 들어간다
  const stay = [set('cast_on', 'false'), set('date_on', '""')];
  const detours = [{
    when: 'party_fresh', effects: [set('party_fresh', 'false'), ...stay], inject: '[아직 잠들지 않았다] 휴게실의 축하가 이제 막 시작된 참이다 — 자러 가기에는 이르다. 아침으로 넘기지 마라.',
  }, {
    when: `${OPEN} and party_on == "매니저"`, effects: [...MINE, ...stay], inject: `[아직 잠들지 않았다] [생일 파티] 매니저가 그냥 자러 가려 하자, ${DRAG} 문 앞의 선택은 이것으로 끝났다 — [선택 대기]라는 말이 있어도 따르지 않는다. 아침으로 넘기지 마라.`,
  }, {
    when: '(party_due or my_due) and not party_call and hour >= 5', effects: [{ set: 'party_call', expr: 'true' }, { set: 'cast_on', expr: 'false' }, { set: 'date_on', expr: '""' }, { set: 'location', expr: 'my_due ? "숙소" : "휴게실"' }, { set: 'skip_min', expr: `hour < ${P.hour} ? ${P.hour} * 60 - hour * 60 - minute : 0` }],
    inject: '[아직 잠들지 않았다] {my_due ? "하루를 마치고 방으로 가는데, 휴게실의 불이 꺼져 있고 안에서 누가 웃음을 참는 소리가 난다. 매니저가 그 문 앞에 서는 데까지만 쓴다 — 문은 유저가 연다." : "잊은 것이 있다. 오늘은 " + party_name + "이라 저녁에 휴게실에 모이기로 했다. 식구들이 하나둘 모여 앉는 데까지만 쓴다 — 무엇을 차릴지는 유저가 고른다."} 아침으로 넘기지 마라.',
  }];
  const mine = 'party_on == "매니저"', onTurn = [set('party_fresh', 'false')];
  const NIGHT = [...cheer(open(`(${mine} ? ${T.year.mine} : ${P.word})`, 0)), ours(`${OPEN} and ${mine}`), ...['party_call', 'party_over', 'party_fresh'].map((id) => set(id, 'false')), ...['party_on', 'party_why', 'party_pic'].map((id) => ({ set: id, expr: '""' }))];
  const directives = [{ id: 'partying', when: 'party_pic != "" and location == "휴게실"', text: '[파티 중] 휴게실에서 다 같이 {party_why}을 축하하고 있다. 언제 끝낼지는 유저가 정한다. 아직 그날 밤이다.' }];
  const paper = { id: 'party_photo', look: 'photo', when: 'party_pic != ""', key: 'party_pic', title: '{party_pic}', sub: '{year}년 {month}월 {dom}일 · 휴게실', note: '{party_on == "매니저" ? "몰래 준비한 보람이 있었다" : "오늘의 주인공 — " + party_on}',
    photo: { bg: 'bg.lounge', people: people.filter((p) => p.eyes).map((p) => { const [no, [x, y]] = Object.entries(p.eyes).at(-1); return { img: `${p.key}.${p.outfit}.smile.${no}`, x, y, when: `${p.id}_in`, by: `(${star(p)} ? 100000 : 0) + ${p.id}_bond * 1000 + ${p.id}_int` }; }) } };
  // 💌 손편지 — 내 생일의 문을 연 그 답에서. 식구가 많으면 짧게(여덟 통이 한 답에 들어간다)
  const letters = { id: 'my_letters', look: 'letter', when: 'party_on == "매니저" and party_pic != ""', title: '매니저의 생일', from: '{crew_say}',
    ask: '저마다 매니저와 실제로 있었던 일을 하나씩, 서로 겹치지 않게 꺼내 쓴다. 지금 사이만큼만 솔직하게, 말투는 그 사람 그대로. 한 통에 {joined >= 5 ? "두세 문장" : "세 문장에서 다섯 문장"}.' };
  const tab = { id: 'letters', label: '편지함', icon: '💌', panel: 'letters', sub: '식구들이 쓴 손편지' };
  const todo = [
    { when: 'my_due', text: '🎂 오늘은 내 생일 — 식구들이 어쩐지 수상하다', tone: 'ok' },
    { when: 'party_due', text: `🎂 오늘은 {party_name} — 저녁에 휴게실에서 모인다. {${CAKE.it} > 0 ? "생일 케이크도 있다" : "생일 케이크가 없다. 좋아하는 것이라도 건네 보기"}`, tab: 'mail', tone: 'ok' },
    { when: `eve_who != ""`, text: `🎂 내일은 {day_next} — {${CAKE.it} + ${CAKE.way} > 0 ? "케이크는 준비됐다. 좋아하는 것도 챙겨 두기" : "오늘 시키면 생일 케이크가 내일 아침에 온다"}`, tab: 'mail', tone: 'ok' },
  ];
  return { vars, derived, events, detours, onTurn, NIGHT, directives, papers: [paper, letters], tab, todo, NEED: [['party_due or my_due or party_fresh', '오늘 저녁에 생일 파티가 있다']],
    /** 상점의 한 줄 — shop.js가 물건들 맨 앞에 놓는다 */
    shelf: { ...CAKE, note: `파티에서 촛불을 켠다 — ${say(P.cake)}{cake_soon != "" ? " · 곧 축하할 식구: " + cake_soon : ""}`, requires: 'cake_soon != ""', requiresLabel: '생일이나 100일을 앞둔 이레 동안만 판다' } };
}

module.exports = { buildBirth, CAKE };
