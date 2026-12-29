'use strict';
// 💞 인연 — 친밀도 다섯 단계 (심코어 bonds). schema.js가 부른다. 설계: docs/design-바이오로이드-인연.md §3 ①
// 사람마다의 태도(단계마다 한 줄) · 둘만의 장면(넷) · 부르는 톡(넷)은 인물/<이름>.js의 bond에 있다. 안 적은 사람은 아래 STAGES의 기본 글을 쓴다. 숫자는 numbers.js의 bond.
// opens에는 지금 정말로 열리는 것만 적는다 — 데이트와 찾아오기는 date.js, 질투는 다음 덩어리(설계 §3 ③)에서.
// 상애의 note는 인연 앱의 카드에만 보인다(메인에게는 manner가 간다) — 끝 단계라 '다음'이 안 적히니, 거기서 [서약] 탭(vow.js)으로 가는 길을 일러 준다.
const T = require('./numbers');
const B = T.bond, Q = JSON.stringify;

const STAGES = [
  { name: '낯섦', note: '일로 만난 사이', manner: '일 이야기가 먼저다. 묻는 말에 답하고 제 이야기는 아낀다' },
  { name: '친숙', note: '농담하고 먼저 말을 건다', opens: '먼저 오는 톡이 늘고, 낮에 가끔 찾아온다', manner: '농담이 섞이고 일이 아닌 이야기를 먼저 꺼낸다' },
  { name: '친애', note: '챙겨 주고 응석도 부린다', opens: '쉬는 날 둘이서 데이트를 갈 수 있다', manner: '끼니와 잠을 챙기고, 힘든 날에는 힘들다고 말한다' },
  { name: '연모', note: '둘만 있으면 달라진다', opens: '밤에 숙소로 찾아온다', manner: '눈이 마주치면 말이 늦어지고, 곁에 있을 핑계를 만든다' },
  { name: '상애', note: '서로 마음을 안다 — 반지와 서약은 위의 [서약] 탭에서', opens: '찾아온 밤에는 아침도 같이 맞는다', manner: '숨기지 않고 다정하다. 앞날을 함께 이야기한다' },
];
const LAST = STAGES.length - 1;

/** @param h { people, iga, near(그 사람이 매니저와 같은 곳에 있을 수 있나 — 여행 중이면 같이 간 사람뿐, voyage.js), tie(「사이」에 적을 말을 바꾼다 — 서약한 사람, vow.js) } */
function buildBond({ people, iga, near, tie = (p, rest) => rest }) {
  const vars = (p) => [{ id: `${p.id}_bond`, label: `${p.name} 단계`, type: 'int', init: 0, min: 0, max: LAST, quiet: true }];
  const full = (p) => `${p.id}_in and ${p.id}_int >= ${B.top} and ${p.id}_bond < ${LAST}`;
  const byStage = (p, list) => list.reduceRight((rest, x, i) => (i === list.length - 1 ? Q(x) : `(${p.id}_bond == ${i} ? ${Q(x)} : ${rest})`), '""');
  return {
    vars, LAST,
    bonds: {
      on: true, label: '인연', icon: '💞', top: B.top, perDay: B.day,
      guide: '지금 매니저와의 사이다. 말투와 거리를 여기에 맞춘다. 단계 이름과 숫자는 이야기에 쓰지 않고, 아직 먼 사람을 서둘러 가깝게 그리지 않는다.',
      scene: '하루 일을 마치고 둘만 남은 자리에서, {name}에게 그동안 못 한 이야기가 있다.',
      stages: STAGES.map((s, i) => ({ ...s, first: B.first[i] })),
      people: people.map((p) => { const e = p.eyes ? Object.entries(p.eyes).at(-1) : null; return { id: p.id, name: p.name, value: `${p.id}_int`, stage: `${p.id}_bond`, when: `${p.id}_in`, ready: `not ${p.id}_tank and ${p.id}_down == 0 and ${near(p)}`, ...(e ? { img: `${p.key}.${p.outfit}.smile.${e[0]}`, x: e[1][0], y: e[1][1] } : {}), ...(p.bond ? { manners: p.bond.manner, scenes: p.bond.scene } : {}) }; }),
    },
    derived: [
      ...people.map((p) => ({ id: `${p.id}_tie`, label: `${p.name} 사이`, expr: tie(p, `bond_${p.id}`) })),
      { id: 'tie_n', label: '할 이야기가 있는 사람 수', expr: people.map((p) => `(${full(p)} ? 1 : 0)`).join(' + ') },
    ],
    // 마음이 가득 찬 사람이 톡으로 부른다 — 단추를 누르면 인연 앱
    notices: people.map((p) => ({ id: `${p.id}_call`, room: p.id, when: full(p), key: `${p.id}_bond`, go: 'bonds', text: p.bond ? `{${byStage(p, p.bond.call)}}` : `{${Q(`매니저, 잠깐 시간 괜찮아? ${iga(p.name)} 할 이야기가 있어서.`)}}` })),
    todo: [
      { when: 'bond_ask != ""', text: '💞 다음 입력 — {bond_ask}, 둘만의 장면', tab: 'bonds', tone: 'ok' },
      { when: 'bond_ready != "" and bond_ask == ""', text: '💞 {bond_ready} — 할 이야기가 있는 눈치다', tab: 'bonds', tone: 'ok' },
    ],
    tab: { id: 'bonds', label: '인연', icon: '💞', panel: 'bonds', badge: 'tie_n', sub: '{bond_ready != "" ? bond_ready + " — 할 이야기가 있다" : "식구마다의 사이"}' },
    /** 좋아하는 것을 건넸을 때 오르는 친밀도 — snack · goods는 그 물건인지 묻는 식 */
    gift: (p, snack, goods) => `((${snack} ? ${B.snack} : 0) + (${goods} ? ${B.goods} : 0)) * (${p.id}_bday ? 2 : 1) + (${p.id}_bday ? ${B.bday} : 0)`,
  };
}

module.exports = { buildBond, STAGES, LAST };
