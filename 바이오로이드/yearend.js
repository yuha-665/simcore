'use strict';
// 🎊 송년회 — 12월 31일 저녁의 시상. schema.js가 부른다. 설계: docs/design-바이오로이드-송년회.md, 숫자는 numbers.js의 yearend
//
// - 상은 넷(유저 2026-12-29): 한 해 동안 가장 많이 만든 품목 셋의 차례대로 1등상 · 2등상 · 3등상, 그리고 농담 상 하나.
//   1등상 = 첫째 품목을 가장 많이 만든 사람. 2등상 = 둘째 품목을, 1등상을 받은 사람을 빼고 가장 많이 만든 사람. 3등상 = 셋째 품목을, 앞의 둘을 빼고 가장 많이 만든 사람(유저: 「우유에서 가장 생산을 많이한 사람 1등상, 꿀을 제일 많이 생산한 1등상을 제외한 사람 2등상 …」).
//   그래서 한 사람은 등수 상을 하나만 받는다. 뺀 뒤에 그 품목을 만든 사람이 없으면 그 상은 건너뛰고, 등수는 준 차례대로 붙인다(2등상 없이 3등상만 주지 않는다).
// - 농담 상 = 제일 많이 쓰러진 사람의 꽈당상. 아무도 안 쓰러진 해에는 모두가 받는 무사고상. 등수 상과 겹쳐 받을 수 있다.
// - 품목끼리는 하루 기준량이 달라(식수 32L · 술 4병) 개수로 견주면 식수가 늘 이긴다. 기준량으로 나눈 「며칠 치」로 차례를 매긴다(numbers.js의 yearend.by — 'count'로 바꾸면 개수 그대로). 같으면 표의 앞 품목 · 먼저 온 식구.
// - 저절로 열린다(유저: 놓치지 않게) — 저녁에 정제소에 있으면 그 답 뒤에, 그 전에 하루 마감을 누르면 송년회부터(끼어들기). 이야기가 그 밤을 넘겨 버렸으면 새해 첫날 저녁에 하루 늦게 연다(한 해 기록은 그날 밤에야 비운다 — yearbook.js).
// - 고르는 것이 없다. 누가 받는지는 한 해 기록이 정한다. 상품도 없다(유저) — 기분 · 포만도 · 친밀도만 오른다.
// - 식구의 생일이나 100일과 겹친 날은 저녁에 저절로 안 열린다. 생일 파티를 마치고 하루 마감을 누르면 그때 온다(끼어들기의 차례 — schema.js).
// - 사람마다 상을 받는 모습은 인물/<이름>.js의 prize 한 줄. 안 적은 사람은 아래 PLAIN을 쓴다.
const T = require('./numbers'), { id: rec } = require('./yearbook'), { told } = require('./paper');
const Q = JSON.stringify, NAME = '송년회', JOKE = '꽈당상', SAFE = '무사고상', STAR = '💫', NBSP = '\u00a0';
const PLACES = [['🥇', '1등상'], ['🥈', '2등상'], ['🥉', '3등상']];
const PLAIN = '메달을 받아 들고 한참 들여다보다가 목에 건 채로 자리로 돌아간다';

/** @param h { people, int, Q1, goods: { 품목: { v, unit } } } */
function buildYearend({ people, int, Q1, goods }) {
  const E = T.yearend, DAYS = E.by !== 'count';   // 부를 때 읽는다 — 시험이 견주는 법을 바꿔 가며 짓는다
  const set = (id, expr) => ({ set: id, expr: String(expr) }), text = (id, label) => ({ id, label, type: 'text', init: '', ...Q1 });
  const G = Object.entries(goods).map(([name, g], i) => ({ name, v: g.v, unit: g.unit, q: T.goods[name].q, i })), RANKS = [1, 2, 3];
  const made = (p, g) => rec(p, g.v), fell = (p) => `(${p.id}_in ? ${rec(p, 'down')} : 0)`, most = (l) => (l.length > 1 ? `max(${l.join(', ')})` : l[0]);
  const byGood = (x, f, other = '""') => G.reduceRight((rest, g) => `(${x} == ${Q(g.name)} ? ${f(g)} : ${rest})`, other);
  /** 네 자리부터 쉼표 — 식에는 숫자를 꾸미는 함수가 없다 */
  const comma = (x) => `(${x} >= 1000 ? "" + floor(${x} / 1000) + "," + (${x} % 1000 < 10 ? "00" : (${x} % 1000 < 100 ? "0" : "")) + (${x} % 1000) : "" + ${x})`;
  /** 맞는 사람만 이어 적는다 */
  const list = (f, say = (p) => Q(p.name), sep = ' · ') => people.map((p, i) => `(${f(p)} ? ${i ? `(${people.slice(0, i).map(f).join(' or ')} ? ${Q(sep)} : "") + ` : ''}${say(p)} : "")`).join(' + ');
  /** n째 상을 받을 수 있는 사람 — 있는 식구이고, 앞의 상을 안 받았다 */
  const free = (p, n) => [`${p.id}_in`, ...RANKS.filter((k) => k < n).map((k) => `ye_w${k} != ${Q(p.name)}`)].join(' and ');
  /** 되는 것만 가운뎃점으로 잇는다 — [[조건, 글]] */
  const chain = (items) => `(${items.map(([when, say], i) => `(${when} ? ${i ? `(${items.slice(0, i).map((x) => x[0]).join(' or ')} ? " · " : "") + ` : ''}${say} : "")`).join(' + ')})`;
  const BOOK = [['work', '일한 날'], ['fine', '상급을 낸 날'], ['talk', '매니저와 이야기한 날'], ['pair', '매니저가 일을 거든 날'], ['cast', '방송에 나온 날'], ['date', '데이트한 날']];
  const won = (p) => `(ye_r_${p.id} > 0 or ye_fw == ${Q(p.name)})`, byPlace = (r, l) => l.reduceRight((rest, x, i) => `(${r} == ${i + 1} ? ${x} : ${rest})`, '0');

  const vars = [int('ye_seen', '송년회를 치른 해', 0, 0, 99999, Q1), int('ye_n', '치른 송년회', 0, 0, 999, Q1), text('ye_day', '송년회를 연 날'), { id: 'ye_new', label: '송년회의 첫 장면', type: 'bool', init: false, ...Q1 }, { id: 'ye_hold', label: '시상의 답으로 끼어듦', type: 'bool', init: false, ...Q1 }];

  const derived = [
    { id: 'ye_year', label: '보내는 해', expr: 'month == 1 ? year - 1 : year' },
    { id: 'ye_late', label: '하루 늦은 송년회', expr: 'month == 1' },
    { id: 'ye_due', label: '열 송년회가 있음', expr: 'ye_seen != ye_year and ((month == 12 and dom == 31) or (month == 1 and dom == 1))' },
    // 품목마다 — 올해 만든 양, 견줄 값(며칠 치 = 기준량의 백분율, 또는 개수 그대로), 차례(0이 으뜸)
    ...G.map((g) => ({ id: `ye_q_${g.v}`, label: `올해 만든 ${g.name}`, expr: people.map((p) => `(${p.id}_in ? ${made(p, g)} : 0)`).join(' + ') })),
    ...G.map((g) => ({ id: `ye_s_${g.v}`, label: `${g.name} 견줄 값`, expr: DAYS ? `round(ye_q_${g.v} * 100 / ${g.q})` : `ye_q_${g.v}` })),
    ...G.map((g) => ({ id: `ye_k_${g.v}`, label: `${g.name}의 차례`, expr: G.filter((o) => o !== g).map((o) => `(ye_s_${o.v} ${o.i < g.i ? '>=' : '>'} ye_s_${g.v} ? 1 : 0)`).join(' + ') })),
    // 차례대로 — n째로 많이 만든 품목, 그것을 (앞에서 받은 사람을 빼고) 가장 많이 만든 사람과 그 양. 뺀 뒤에 만든 사람이 없으면 받는 사람이 비어 있다
    ...RANKS.flatMap((n) => [
      { id: `ye_g${n}`, label: `${n}째로 많이 만든 품목`, expr: G.reduceRight((rest, g) => `(ye_k_${g.v} == ${n - 1} and ye_q_${g.v} > 0 ? ${Q(g.name)} : ${rest})`, '""') },
      ...G.map((g) => ({ id: `ye_m${n}_${g.v}`, label: `${g.name} ${n}째 상의 양`, expr: most(people.map((p) => `(${free(p, n)} ? ${made(p, g)} : 0)`)) })),
      ...G.map((g) => ({ id: `ye_x${n}_${g.v}`, label: `${g.name} ${n}째 상의 사람`, expr: people.reduceRight((rest, p) => `(ye_m${n}_${g.v} > 0 and ${free(p, n)} and ${made(p, g)} == ye_m${n}_${g.v} ? ${Q(p.name)} : ${rest})`, '""') })),
      { id: `ye_w${n}`, label: `${n}째 품목의 상을 받는 사람`, expr: byGood(`ye_g${n}`, (g) => `ye_x${n}_${g.v}`) },
      { id: `ye_a${n}`, label: `${n}째 품목의 상 — 만든 양`, expr: byGood(`ye_g${n}`, (g) => `${Q(`${g.name} `)} + ${comma(`ye_m${n}_${g.v}`)} + ${Q(g.unit)}`) },
    ]),
    { id: 'ye_top', label: '가장 많이 만든 품목', expr: 'ye_g1 + (ye_g2 != "" ? " · " + ye_g2 : "") + (ye_g3 != "" ? " · " + ye_g3 : "")' },
    // 등수 — 준 차례대로 붙인다. 둘째 품목의 상이 건너뛰어졌으면 셋째 품목의 상이 2등상이다
    { id: 'ye_o3', label: '셋째 품목의 상의 등수', expr: 'ye_w2 != "" ? 3 : 2' },
    ...people.map((p) => ({ id: `ye_r_${p.id}`, label: `${p.name}의 등수`, expr: `ye_w1 == ${Q(p.name)} ? 1 : (ye_w2 == ${Q(p.name)} ? 2 : (ye_w3 == ${Q(p.name)} ? ye_o3 : 0))` })),
    // 농담 상 — 가장 많이 쓰러진 사람. 아무도 안 쓰러졌으면 모두에게
    { id: 'ye_fall', label: '가장 많이 쓰러진 횟수', expr: most(people.map(fell)) },
    { id: 'ye_fw', label: `${JOKE}을 받는 사람`, expr: people.reduceRight((rest, p) => `(ye_fall > 0 and ${fell(p)} == ye_fall ? ${Q(p.name)} : ${rest})`, '""') },
    // 글 — sp: AI에게 가는 줄은 보통 빈칸, 시상 한 장은 그림 글자 · 상 이름 · 받는 사람 사이가 줄이 안 갈리는 빈칸(줄이 상과 상 사이에서만 갈리게)
    ...[['ye_says', ' ', `ye_fw != "" ? ${Q(`${STAR} ${JOKE} — `)} + ye_fw + "(올해 " + ye_fall + "번 쓰러졌다)" : ${Q(`${STAR} ${SAFE} — 식구 모두(올해 아무도 쓰러지지 않았다)`)}`],
      ['ye_card', NBSP, `ye_fw != "" ? ${Q(`${STAR}${NBSP}${JOKE}${NBSP}—${NBSP}`)} + ye_fw + "(" + ye_fall + "번)" : ${Q(`${STAR}${NBSP}${SAFE}${NBSP}—${NBSP}식구 모두`)}`]].map(([id, sp, joke]) => {
      const name = (k) => Q(`${PLACES[k][0]}${sp}${PLACES[k][1]}${sp}—${sp}`), line = (n, label) => `(ye_w${n} != "" ? ${label} + ye_w${n} + "(" + ye_a${n} + ") · " : "")`;
      return { id, label: id === 'ye_says' ? '올해의 상' : '올해의 상(종이)', expr: `${line(1, name(0))} + ${line(2, name(1))} + ${line(3, `(ye_o3 == 3 ? ${name(2)} : ${name(1)})`)} + (${joke})` };
    }),
    // 등수 차례로 — 농담 상만 받은 사람은 끝에
    { id: 'ye_names', label: '상을 받는 사람', expr: 'ye_w1 + (ye_w2 != "" ? " · " + ye_w2 : "") + (ye_w3 != "" ? " · " + ye_w3 : "") + (ye_fw != "" and ye_fw != ye_w1 and ye_fw != ye_w2 and ye_fw != ye_w3 ? (ye_w1 != "" ? " · " : "") + ye_fw : "")' },
    { id: 'ye_lines', label: '상을 받는 모습', expr: list(won, (p) => Q(`${p.name} — ${p.prize || PLAIN}`), ' / ') },
    // 한 해의 기록(yearbook.js) — 상은 품목과 쓰러진 횟수로만 정하고, 나머지 여섯 칸은 시상 사이의 이야깃거리로 건넨다(rev 60). 0인 칸과 아무것도 없는 사람은 뺀다
    { id: 'ye_book', label: '한 해의 기록', expr: list((p) => `(${p.id}_in and ${BOOK.map(([k]) => rec(p, k)).join(' + ')} > 0)`, (p) => `${Q(`${p.name} — `)} + ${chain(BOOK.map(([k, say]) => [`${rec(p, k)} > 0`, `${Q(`${say} `)} + ${rec(p, k)}`]))}`, ' / ') },
  ];

  // 여는 순간 — 모두의 기분 · 포만도 · 친밀도, 받는 사람은 등수만큼 더. 고르는 것이 없어 저녁의 사건과 끼어들기가 같은 것을 쓴다
  const add = (v, n, hi = 100) => `min(${hi}, ${v} + ${n})`;
  const HOLD = [
    ...people.flatMap((p) => [
      set(`${p.id}_mood`, `${p.id}_in ? ${add(`${p.id}_mood`, `${E.all.mood} + ${byPlace(`ye_r_${p.id}`, E.prize.mood)} + (ye_fw == ${Q(p.name)} or ye_fall == 0 ? ${E.joke.mood} : 0)`)} : ${p.id}_mood`),
      set(`${p.id}_sat`, `${p.id}_in ? ${add(`${p.id}_sat`, E.all.sat)} : ${p.id}_sat`),
      set(`${p.id}_int`, `${p.id}_in ? ${add(`${p.id}_int`, `${E.all.int} + ${byPlace(`ye_r_${p.id}`, E.prize.int)}`, T.bond.top)} : ${p.id}_int`),
    ]),
    told('ye', 'ye_says'),   // 다음 월요일 신문에 실린다(paper.js) — 한 해의 기록은 새해 첫날 밤에 지워지므로 지금 적는다
    set('ye_day', 'today_key'), set('ye_new', 'true'), set('ye_n', 'ye_n + 1'), set('location', '"휴게실"'), set('ye_seen', 'ye_year'),   // ye_seen이 마지막 — 그 뒤로는 열 송년회가 없다
  ];
  const events = [
    // 먼저 둔다 — 아래 사건이 답 뒤에 켠 첫 장면은 다음 답까지 남아야 한다(사건은 차례대로 돈다)
    { id: 'ye_seen', when: 'ye_new', effects: [set('ye_new', 'false')] },
    { id: 'yearend', when: `ye_due and hour >= ${E.from} and party_at and party_star == "" and not has(day_ids, "my_day")`, effects: HOLD,
      notify: '저녁이 되자 휴게실에 식구들이 다 모였다 — 오늘은 송년회다. 무엇을 하는지는 [송년회]에 적힌 대로다.' },
  ];
  // 하루 마감을 먼저 눌렀다 — 저녁으로 가서 송년회부터. 다시 누르면 잔다.
  // 둘째 줄: 저녁의 사건이 막 열었는데(시상의 답은 아직) 바로 하루 마감을 눌렀다 — 시상을 건너뛰고 자 버리지 않게 그 답을 시상으로 쓴다
  const detours = [{
    when: 'ye_due and hour >= 5',
    effects: [...HOLD, set('ye_hold', 'true'), set('cast_on', 'false'), set('date_on', '""'), set('skip_min', `hour < ${E.hour} ? ${E.hour} * 60 - hour * 60 - minute : 0`)],
    inject: '[아직 잠들지 않았다] 잊은 것이 있다 — 오늘 저녁은 송년회다. 식구들이 휴게실에 상을 차려 놓고 매니저를 기다리고 있었다. 무엇을 하는지는 [송년회]에 적힌 대로다. 아침으로 넘기지 마라.',
  }, {
    // 한 번만(ye_hold) — 첫 장면 표시(ye_new)는 사건이 거두는데, 그것만 믿으면 사건이 없는 봇에서 밤이 안 넘어간다
    when: 'ye_new and not ye_hold and ye_day == today_key and hour >= 5', effects: [set('ye_hold', 'true'), set('cast_on', 'false'), set('date_on', '""'), set('location', '"휴게실"')],
    inject: '[아직 잠들지 않았다] 휴게실에서 송년회가 막 시작된 참이다 — 자러 가기에는 이르다. 무엇을 하는지는 [송년회]에 적힌 대로다. 아침으로 넘기지 마라.',
  }];

  const open = `(ye_late ? "새해 첫날 저녁, 어제 못 연 송년회를 하루 늦게 연다. " : "한 해의 마지막 저녁이다. ")`;
  const rule = `(ye_top != "" ? "올해 가장 많이 만든 품목(차례대로): " + ye_top + ". 첫째 품목을 가장 많이 만든 사람이 1등상, 그다음 품목은 앞서 상을 받은 사람을 빼고 가장 많이 만든 사람이 차례로 2등상 · 3등상을 받는다. " : "올해는 만들어 낸 것이 없어 등수 상은 없다. ")`;
  const directives = [{
    id: 'yearend', when: 'ye_day == today_key',
    text: `{ye_new ? "[${NAME}] " + ${open} + "휴게실에 식구가 다 모여 상을 차렸다 — 한 해를 닫는 송년회다. " + ${rule} + "누가 받는지는 한 해의 장부로 이미 정해져 있다(바꾸지 않는다): " + ye_says + ". 식구 하나가 장부를 들고 차례로 부르고, 종이로 접은 메달을 매니저가 목에 걸어 준다 — 건네는 말은 유저에게 맡기고 매니저의 말과 속마음은 대신 쓰지 않는다." + (joined == 1 ? " 식구가 하나뿐이라 부르는 사람도 받는 사람도 같다 — 그것부터가 웃음거리다." : "") + (ye_lines != "" ? " 상을 받는 모습: " + ye_lines + "." : "") + (ye_book != "" ? " 한 해의 기록(날 수): " + ye_book + ". 상을 부르는 사이사이 한두 마디 거리로만 꺼낸다 — 숫자를 줄줄이 읽지 않고, 상을 못 받은 식구에게도 이 가운데 하나는 짚어 준다." : "") + " 상품은 없다 — 박수와 한마디가 전부다. 못 받은 식구도 한마디씩 거든다." + (ye_fw != "" ? " ${JOKE}은 내년에는 쉬어 가며 하자는 뜻으로 준다." : "") + " 놀리더라도 다정하게, 어둡게 가지 않는다." : "[${NAME}의 밤] 오늘 저녁 휴게실에서 송년회를 열고 올해의 상을 나눴다 — " + ye_says + ". 아직 그날 밤이다. 언제 자리를 접을지는 유저가 정한다."}`,
  }];

  /** 하루 마감 — 첫 장면을 접는다. 연 날(ye_day)은 날짜가 바뀌면 저절로 안 맞는다 */
  const NIGHT = [set('ye_new', 'false'), set('ye_hold', 'false')];

  // 🧾 시상 — 송년회의 첫 답이 끝난 자리에 한 장. 사진은 상을 받은 사람부터
  const paper = {
    id: 'yearend', look: 'cert', when: 'ye_day == today_key and not ye_new', key: 'ye_day', title: `${NAME} 시상`, sub: '{ye_year}년 · 섹터 7 정제소',
    text: '{ye_top != "" ? "가장 많이 만든 것 — " + ye_top : "한 해의 웃음"}', amount: '{ye_names != "" ? ye_names : "식구 모두"}', more: '{ye_card}', sign: '정제소 식구 일동', seal: NAME,
    photo: { bg: 'bg.lounge', note: '{ye_year}년의 마지막 사진', people: people.filter((p) => p.eyes).map((p) => { const [no, [x, y]] = Object.entries(p.eyes).at(-1); return { img: `${p.key}.${p.outfit}.smile.${no}`, x, y, when: `${p.id}_in`, by: `(${won(p)} ? 100000 : 0) + ${p.id}_bond * 1000 + ${p.id}_int` }; }) },
  };

  const todo = [{ when: 'ye_due', text: `🎊 {ye_late ? "어제 못 연 송년회 — 오늘 저녁" : "오늘 저녁은 송년회 —"} 휴게실에 다 같이 모여 올해의 상을 나눈다`, tone: 'ok' }];
  return { vars, derived, events, detours, directives, NIGHT, paper, todo, NEED: [['ye_due or (ye_new and ye_day == today_key)', '오늘 저녁에 송년회가 있다']] };   // 막 열려 시상의 답을 기다리는 동안에도 빨리 가기는 못 건다
}

module.exports = { buildYearend, PLAIN, NAME, JOKE, SAFE, PLACES };
