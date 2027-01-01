'use strict';
// 🤝 같이 일하기 — 그날 일하는 사람 하나를 거들러 간다. schema.js가 부른다. 설계: docs/design-바이오로이드-물려받은-정제소.md §3, 숫자는 numbers.js의 together
//
// - 생산은 밤에 숫자로만 정산된다. 그 장면으로 가는 문이 없어서, 처음 하는 사람은 무엇을 해야 할지 몰랐다(유저 2026-12-28).
// - 데이트(date.js)와 같은 틀이다: 태블릿에서 걸고 → 다음 입력에 그 자리로 간다. 다른 데로 옮기거나 하루를 마치면 끝난다. 하루 한 사람.
// - 덤은 조금 — 그날 밤 그 사람의 상급 확률, 농장이면 사료. 안 해도 손해는 없다. 양과 등급은 밤에 시스템이 정한다.
// - 누구와를 '아무나'로 두면 이야기한 지 가장 오래된 사람이다(folk.js의 lone).
const T = require('./numbers'), { gone } = require('./voyage'), P = T.together, Q = JSON.stringify;
const ANY = '아무나', FARM = '농장', PROMO = '홍보', REST = '휴식', PLACE = { [FARM]: '밭', [PROMO]: '휴게실' }, ROOM = '생산실';
const wa = (s) => s + ((s.charCodeAt(s.length - 1) - 0xac00) % 28 > 0 ? '과' : '와');

// 일마다 작은 일 셋 — 하나를 굴려 첫 장면에 붙인다. 무슨 일이 있는지만 적고, 날씨 · 계절 · 숫자와 어긋날 말은 적지 않는다
const TALES = {
  우유: ['거름천이 해져 새것으로 갈아 끼우는 법부터 배운다.', '병을 식히는 물이 미지근해 찬물을 몇 번이고 길어 온다.', '병뚜껑이 잘 안 물려 하나씩 손으로 눌러 닫는다.'],
  꿀: ['꿀이 굳어 병을 따뜻한 물에 담가 두고 기다린다.', '맛보느라 덜어 낸 한 숟갈 때문에 저울이 안 맞는다.', '병에 묻은 꿀로 손이 끈적해져 문손잡이를 못 잡는다.'],
  술: ['통 하나가 유난히 세게 끓어 마개가 튀어 오른다.', '첫 잔의 맛을 두고 서로 다른 말을 한다.', '병에 붙일 이름표를 무엇으로 할지 둘이서 정한다.'],
  식수: ['펌프가 쿨럭거려 한 사람이 손으로 꼭 잡고 있어야 한다.', '눈을 감고 어느 통의 물인지 맞히는 내기를 한다.', '거름통을 갈 때가 되어 낡은 배관과 씨름한다.'],
  연료: ['건조기가 덜컹거려 한 사람이 몸으로 눌러야 한다.', '포대 저울이 조금 기울어 몇 번이고 다시 단다.', '잘 마른 것 하나를 난로에 넣어 불이 붙는지 본다.'],
  홍보: ['찍어 둔 영상에 손가락이 반쯤 들어가 처음부터 다시 찍는다.', '물건을 제일 예쁘게 놓을 자리를 두고 둘의 생각이 갈린다.', '저녁에 읽을 인사말을 몇 번이고 소리 내어 연습한다.'],
  농장: ['암탉 한 마리가 장화 위에 올라앉아 안 내려온다.', '손수레 바퀴가 빠져 둘이서 밀어야 움직인다.', '제일 큰 것을 먼저 찾는 쪽이 이기는 내기를 한다.'],
};

/** @param h { people, int, Q1, SUN } */
function buildWork({ people, int, Q1, SUN }) {
  const bool = (id, label) => ({ id, label, type: 'bool', init: false, ...Q1 }), text = (id, label) => ({ id, label, type: 'text', init: '', ...Q1 }), set = (id, expr) => ({ set: id, expr: String(expr) });
  const who = (x, f, other = '""') => people.reduceRight((rest, p) => `(${x} == ${Q(p.name)} ? ${f(p)} : ${rest})`, other);
  const able = (p) => `(${p.id}_in and ${p.id}_down == 0 and not ${p.id}_tank and not holiday and not fest and not ${gone(p)} and today_${p.id} != "" and today_${p.id} != ${Q(REST)})`;
  const byJob = (x, f) => { const l = Object.keys(TALES); return l.slice(0, -1).reduceRight((rest, j) => `(${x} == ${Q(j)} ? ${f(j)} : ${rest})`, f(l.at(-1))); };

  const vars = [
    { id: 'pair_who', label: '같이 일할 사람', type: 'enum', enum: [ANY, ...people.map((p) => p.name)], init: ANY, ...Q1 },
    text('pair_on', '같이 일하는 중인 사람'), text('pair_day', '오늘 같이 일한 사람'), bool('pair_new', '같이 일하는 첫 장면'), int('pair_no', '일하다 있는 일', 1, 1, 3, Q1), int('pairs', '같이 일한 날', 0, 0, 9999, Q1),
  ];
  const derived = [
    { id: 'pair_n', label: '오늘 일하는 사람 수', expr: people.map((p) => `(${able(p)} ? 1 : 0)`).join(' + ') },
    { id: 'pair_top', label: '이야기 못 한 날 — 가장 긴 것', expr: `max(0, ${people.map((p) => `(${able(p)} ? ${p.id}_lone + 1 : 0)`).join(', ')})` },
    // 고른 사람이 일하는 날이면 그 사람, 아니면 이야기한 지 가장 오래된 사람
    { id: 'pair_to', label: '오늘 같이 일할 사람', expr: people.reduceRight((rest, p) => `(pair_who == ${Q(p.name)} and ${able(p)} ? ${Q(p.name)} : ${rest})`, people.reduceRight((rest, p) => `(${able(p)} and ${p.id}_lone + 1 == pair_top ? ${Q(p.name)} : ${rest})`, '""')) },
    { id: 'pair_job', label: '같이 하는 일', expr: `pair_on != "" ? ${who('pair_on', (p) => `today_${p.id}`)} : ${who('pair_to', (p) => `today_${p.id}`)}` },
    { id: 'pair_tale', label: '일하다 있는 일', expr: byJob('pair_job', (j) => `(pair_no == 1 ? ${Q(TALES[j][0])} : (pair_no == 2 ? ${Q(TALES[j][1])} : ${Q(TALES[j][2])}))`) },
    // 못 하는 까닭 — 비어 있으면 갈 수 있다
    { id: 'pair_why', label: '같이 일하러 못 가는 까닭', expr: [
      ['pair_day != ""', '"오늘은 이미 " + ' + who('pair_day', (p) => Q(wa(p.name))) + ' + " 일했다"'], [SUN, '"일요일은 정산하는 날이라 일이 없다"'], ['fest', '"오늘은 다 같이 축제에 간다"'], ['holiday', '"오늘은 " + day_name + " — 다 같이 쉬는 날이다. 일하려면 [달력]에서 휴일 특근을 켠다"'], ['pair_n == 0', '"오늘은 일하는 사람이 없다"'],
      ['cast_on', '"방송 중이다"'], ['date_on != ""', '"데이트 중이다"'], ['away', '"정제소로 돌아가야 한다"'], ['bond_ask != ""', '"다음 입력은 " + bond_ask + "의 이야기다"'], [`hour >= ${P.until} or hour < 5`, '"오늘 일은 끝났다. 내일 낮에 갈 수 있다"'],
    ].reduceRight((rest, [when, say]) => `(${when} ? ${say} : ${rest})`, '""') },
  ];
  const place = Object.entries(PLACE).reduceRight((rest, [j, at]) => `(pair_job == ${Q(j)} ? ${Q(at)} : ${rest})`, Q(ROOM));
  const action = {
    id: 'pair_go', label: '🤝 같이 일하기', mode: 'oneshot', when: 'pair_why == ""', inject: '[같이 일하기] 매니저가 오늘 일을 거들러 왔다 — 누구와 어디서 무슨 일을 하는지는 [같이 일하는 중]에 적힌 대로다. 일을 시작하는 장면부터 쓴다.',
    effects: [set('pair_on', 'pair_to'), set('pair_day', 'pair_on'), set('pair_no', 'rand(1, 3)'), set('pair_new', 'true'), set('pairs', 'pairs + 1'), set('location', place), set('skip_min', `hour < ${P.from} ? ${P.from} * 60 - hour * 60 - minute : 10`)],
  };
  const here = `(location == ${Q(ROOM)} or location == ${Q(PLACE[FARM])} or (pair_job == ${Q(PROMO)} and location == ${Q(PLACE[PROMO])}))`;
  const events = [
    { id: 'pair_seen', when: 'pair_new', effects: [set('pair_new', 'false')] },
    { id: 'pair_end', when: `pair_on != "" and not ${here}`, effects: [set('pair_on', '""')] },
  ];
  const directives = [{
    id: 'pairing', when: `pair_on != "" and ${here}`,
    text: `[같이 일하는 중] {${who('pair_on', (p) => Q(wa(p.name)))}} 단둘이 {location}에서 오늘 몫의 일을 하고 있다 — {pair_job == ${Q(FARM)} ? "밭과 우리를 돌본다" : (pair_job == ${Q(PROMO)} ? "정제소를 알리는 짧은 영상을 찍고 저녁 방송을 준비한다" : pair_job + " 생산이다")}. {pair_new ? "여기서 있는 일: " + pair_tale + " 매니저에게도 거들 만한 일을 하나 건넨다. " : ""}다른 식구는 저마다 제 일을 하느라 이 자리에 없다. 얼마나 나왔는지와 등급, 구독자 수는 밤에 시스템이 정하니 말하지 마라. 언제 마칠지는 유저가 정한다.`,
  }];
  const NIGHT = [set('pair_on', '""'), set('pair_day', '""'), set('pair_new', 'false')];
  const perk = `상급 확률 +${P.hi}%p`, perkFarm = `사료 +${P.feed}포대`, perkPromo = `구독자 +${P.subs}명`;
  const tab = {
    id: 'pair', label: '같이 일하기', icon: '🤝', sub: '{pair_day != "" ? "오늘은 " + pair_day : (pair_n == 0 ? "오늘은 일하는 사람이 없다" : "오늘 일하는 사람 " + pair_n + "명")}',
    note: `그날 일하는 사람을 거들러 간다. 하루에 한 사람, 오후 ${P.until - 12}시 전에. 그날 밤 그 사람의 ${perk}, 농장이면 ${perkFarm}, 홍보면 ${perkPromo}. 안 가도 손해는 없다.`,
    view: 'board', slots: [{ var: 'pair_who', label: '누구와', say: `{pair_who == ${Q(ANY)} ? "이야기한 지 가장 오래된 사람에게 간다" : "쉬는 날이면 일하는 다른 사람에게 간다"}`, keep: true,
      choices: { [ANY]: { note: '이야기한 지 가장 오래된 사람' }, ...Object.fromEntries(people.map((p) => [p.name, { when: `${p.id}_in`, lock: '아직 깨어나지 않았다', note: `{today_${p.id} == "" ? "정산하는 날" : "오늘 " + today_${p.id}} · 컨디션 {${p.id}_cond} · 기분 {${p.id}_mood}{${p.id}_lone > 2 ? " · 이야기한 지 " + ${p.id}_lone + "일" : ""}` }])) } }],
    actions: ['pair_go'],
    actionInfo: { pair_go: { title: '🤝 {pair_to == "" ? "같이 일하기" : pair_to + " · " + pair_job}', note: `{pair_why != "" ? pair_why : "다음 입력에 " + ${place} + (pair_job == ${Q(FARM)} ? "으로" : "로") + " 간다 — 오늘 밤 " + (pair_job == ${Q(FARM)} ? ${Q(perkFarm)} : (pair_job == ${Q(PROMO)} ? ${Q(perkPromo)} : ${Q(perk)}))}`, button: '같이 일하러 가기' } },
  };
  const todo = [{ when: 'pair_why == ""', text: '🤝 오늘 같이 일할 수 있다 — {pair_to}{pair_n > 1 ? " 말고도 " + (pair_n - 1) + "명" : ""}', tab: 'pair', tone: 'ok' }];
  return {
    vars, derived, action, events, directives, NIGHT, tab, todo,
    /** 그날 밤의 덤 — schema.js의 상급 확률과 농장 사료에 더한다 */
    hi: (p) => `(pair_day == ${Q(p.name)} ? ${P.hi} : 0)`, feed: (p) => `(pair_day == ${Q(p.name)} ? ${P.feed} : 0)`,   // 홍보의 덤은 live.js가 센다
    /** 오늘 일의 글 — 메인이 같이 일한 것을 안다 */
    now: (p, rest) => `(pair_day == ${Q(p.name)} ? today_${p.id} + " · 매니저와 같이" : ${rest})`,
  };
}

module.exports = { buildWork, TALES, ANY };
