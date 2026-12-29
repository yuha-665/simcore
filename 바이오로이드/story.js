'use strict';
// 📜 물려받은 정제소 — 인수한 까닭 하나와 1부의 다섯 막(심코어 scenario). schema.js가 부른다. 설계: docs/design-바이오로이드-물려받은-정제소.md §2, 때는 numbers.js의 story
//
// - 막은 조건이 연다. 열린 다음 답에 notify가 장면으로 한 번 실리고, 그 뒤로는 밝혀진 내막(secret)만 쌓인다. 몇 주씩 가는 막이라 지침(direct)은 "평소의 하루가 먼저"다.
// - notify는 엔진이 글 그대로 싣는다({…}가 안 풀린다). direct와 secret은 풀린다.
// - 외상은 옛일이다 — 장부의 돈과 빚을 안 바꾼다. 효과도 없다. 안 봐도 손해가 없다.
// - 매니저가 왜 받기로 했는지, 도시에서 무엇을 했는지는 비워 둔다 — 페르소나마다 다르다(유저 2026-12-28).
// - 새 사람은 안 만든다. 회사는 이름뿐이다. 2부(빚을 다 갚은 뒤)의 막은 planet.js에 있고 buildStory가 이 ACTS 뒤에 잇는다(more). 편지에 고른 답(story_reply)을 읽는다.
const T = require('./numbers'), N = T.story, Q = JSON.stringify;
const COMPANY = '아스테르 합성', END = (COMPANY.charCodeAt(COMPANY.length - 1) - 0xac00) % 28 > 0, CO_IGA = COMPANY + (END ? '이' : '가'), CO_EUN = COMPANY + (END ? '은' : '는');   // 이름을 바꾸면 조사도 따라온다

// 프롤로그의 한 줄 — start.js
const HEIR = '얼굴도 가물가물한 먼 친척이 세상을 떠나며 정제소와 빚을 남겼다. 상속 순서가 앞선 사람들은 빚을 보고 줄줄이 포기했고, 서류가 매니저에게까지 넘어왔다. 매니저는 그냥 받기로 하고 도시를 떠나 왔다. 왜 받기로 했는지, 도시에서 무엇을 했는지는 지어내지 마라 — 유저가 말할 몫이다.';
// 늘 가는 한 줄 — 프롤로그가 멀어져도 사정을 잊지 않게
const ALWAYS = '[인수] 정제소는 매니저의 먼 친척의 유산이다. 앞순위 상속인들이 빚 때문에 모두 포기해 매니저에게까지 왔고, 매니저는 받기로 하고 도시를 떠나 2187년 4월 1일에 왔다. 왜 받았는지와 도시에서의 일은 유저가 말하기 전에는 지어내지 마라.';

const QUIET = '이 이야기는 지금 뒤에 있다. 평소의 하루가 먼저고, 유저가 꺼내면 밝혀진 만큼만 답한다. 그 너머는 인물들도 아직 모른다.';
const NOW = '방금 새로 드러난 일이 있다 — [이벤트]에 적힌 것을 이번 글의 장면으로 그린다. 거기 적힌 데까지만 보여 주고, 매니저가 어떻게 받아들이는지는 유저에게 맡긴다.';

const ACTS = [
  { id: 'heir', label: '상속 서류', now: '친척이 어떤 사람이었고 빚이 왜 생겼는지는 아직 아무도 말해 주지 않았다. 마을 사람들은 그 이야기가 나오면 말끝을 흐린다. 앞질러 지어내지 마라.' },
  { id: 'key', label: '서랍 속 열쇠', now: '열쇠에 맞는 자물쇠는 아직 못 찾았다.',
    unlock: `elapsed >= ${N.key}`,
    notify: '관리 사무실 책상의 맨 아래 서랍이 자꾸 걸려서 통째로 빼냈더니, 서랍 뒤에 작은 열쇠 하나가 테이프로 붙어 있었다. 꼬리표에는 번호도 이름도 없이 “다음 사람에게”라고만 적혀 있다. 정제소의 어느 자물쇠에도 맞지 않는다. 무엇의 열쇠인지는 아직 아무도 모른다.',
    secret: '관리 사무실 서랍 뒤에 친척이 숨겨 둔 열쇠가 있었다. 꼬리표에 “다음 사람에게”라고 적혀 있다.' },
  // 첫 이자를 낸 뒤. 이자가 없는 평화와, 이자를 못 내는 판도 늦게라도 열린다
  { id: 'tab', label: '외상 장부', now: '외상은 옛일이다 — 이제 와서 갚는 사람이 나오거나 지금 장부의 돈과 빚이 바뀌지 않는다.',
    unlock: `elapsed >= ${N.tab} and (rent_full == 0 or rent_run >= 1 or elapsed >= ${N.tabLate})`,
    notify: '보일러실 벽의 녹슨 배전함 뒤에 납작한 철제 캐비닛이 있었다 — 서랍 뒤에서 나온 열쇠가 맞는다. 안에는 친척이 쓴 외상 장부 한 권. 흉년이 들었던 세 해 동안 밀브룩 집집에 식수와 연료와 우유를 내준 기록이고, 받은 칸은 거의 비어 있다. 마지막 장에는 한 줄, “받을 생각 없음.” 그 세 해를 메우느라 중앙신용청에서 빌린 돈이 지금의 빚이다.',
    secret: '빚의 시작은 외상이다. 흉년이 든 세 해 동안 친척은 밀브룩 집집에 식수와 연료와 우유를 외상으로 내주고 끝내 받지 않았고, 그 구멍을 중앙신용청의 대출로 메웠다. 빚만 보고 포기한 앞순위 상속인들은 이 사정을 몰랐다.' },
  // 정제소의 이름이 알려진 뒤. 늦어도 7월 중순에는 온다
  { id: 'bram', label: '브램의 술 한 병', now: '브램 머서는 이제 친척 이야기를 숨기지 않는다.',
    unlock: `elapsed >= ${N.bram} and (rank >= 1 or elapsed >= ${N.bramLate})`,
    notify: '브램 머서의 픽업트럭이 정제소 앞에 섰는데, 장사하러 온 것이 아니다. 조수석에서 라벨도 없는 술 한 병을 꺼내 온다. 친척이 마지막으로 잡화점에 들렀을 때 맡긴 병이고, 정제소에 누가 오면 같이 따라고 했단다. 브램도 마을 사람들도 이번 상속인 역시 포기할 줄 알았다. 그래서 정말로 사람이 왔다는 말에 마을이 제일 먼저 한 일이 첫 주문을 넣는 것이었다. 브램은 친척 이야기를 제 식으로 짧게 꺼낸다.',
    secret: '브램 머서는 친척의 오랜 친구다. 마을은 이번 상속인도 포기할 줄 알았고, 첫 납품 주문은 정말로 온 사람에게 건넨 인사였다. 친척은 정제소에 누가 오면 같이 따라며 브램에게 술 한 병을 맡겨 두었다.' },
  { id: 'unsold', label: '팔지 않은 이유', said: true, now: `${CO_EUN} 아직 편지로만 있다. 사람을 보내거나 해코지하지 않는다.`,
    unlock: `elapsed >= ${N.unsold}`,
    notify: `외상 장부의 뒤표지가 유난히 두꺼웠다 — 풀로 붙인 종이를 뜯자 편지 묶음이 나왔다. 코어 월드의 화학 회사 ${CO_IGA} 몇 해에 걸쳐 정제소를 팔라고 보낸 편지들이고, 갈수록 값이 내려간다. 마지막 편지는 “상속인이 모두 포기하면 경매에서 뵙겠습니다”로 끝난다. 그 밑에 친척의 글씨가 한 줄 있다. “다들 포기할 거다. 그래도 받는 사람이 있으면 그 사람 거다.”`,
    secret: `코어 월드의 화학 회사 ${CO_IGA} 오래전부터 이 정제소를 사려 했고 친척은 끝까지 팔지 않았다. 회사는 상속인이 모두 포기해 경매에 나오기를 기다렸지만 매니저가 받는 바람에 틀어졌다. 친척은 “그래도 받는 사람이 있으면 그 사람 거다”라고 적어 두었다.` },
];

// 마지막 막 며칠 뒤, 매니저 앞으로 온 편지의 답 — [단추, 남는 값, 고른 뒤의 글, 그 뒤로 지침에 붙는 말]
const REPLIES = [
  ['✍️ 팔지 않겠다고 짧게 답장을 쓴다', '거절', '매니저는 팔지 않겠다고 짧게 답장을 써서 우체통에 넣었다.', '매니저는 팔지 않겠다고 답장을 보냈다. 회사의 답은 아직 없다.'],
  ['🔥 보일러에 넣어 태운다', '태움', '매니저는 편지를 다 읽지도 않고 보일러에 넣었다. 종이가 타는 데는 오래 걸리지 않았다.', '매니저는 회사의 편지를 태웠다. 회사는 아직 답을 기다린다.'],
  ['🗄️ 서랍에 넣어 둔다', '보관', '매니저는 편지를 접어 열쇠가 나왔던 그 서랍에 넣어 두었다.', '매니저는 회사의 편지를 서랍에 넣어 두었다. 회사는 아직 답을 기다린다.'],
];
const NONE = '—';

/** @param h { int, enm, Q1, more 2부의 막(planet.js) — said면 편지의 답을 지침에 잇고, first는 막이 열린 답에만 [고른 답, 회사 편지의 첫 줄], enter는 열릴 때의 효과 } */
function buildStory({ int, enm, Q1, more = [] }) {
  const all = [...ACTS, ...more], letterOf = (a) => (a.first ? ` + " 편지의 첫 줄: " + ${a.first.reduceRight((rest, [v, t]) => `(story_reply == ${Q(v)} ? ${Q(`“${t}”`)} : ${rest})`, '"“안녕하십니까.”"')}` : '');
  const said = REPLIES.reduceRight((rest, [, v, , after]) => `(story_reply == ${Q(v)} ? ${Q(after + ' ')} : ${rest})`, '""');
  return {
    vars: [
      int('story_day', '이야기가 열린 날', 0, 0, 99999, Q1), { id: 'story_sent', label: '편지가 옴', type: 'bool', init: false, ...Q1 }, enm('story_reply', '편지의 답', [NONE, ...REPLIES.map((r) => r[1])], NONE, Q1),
    ],
    derived: [
      // 평일 낮의 보통 날 — 명절 · 축제 · 데이트 · 방송 · 외출 · 폭설 · 둘만의 장면과 안 겹친다
      { id: 'story_calm', label: '이야기가 열릴 만한 때', expr: 'dow != 0 and day_id == "" and hour >= 7 and hour < 18 and not cast_on and not in_town and not snow_shut and date_day == "" and night_on == "" and pair_on == "" and bond_ask == "" and party_on == ""' },
      { id: 'story_told', label: '브램이 털어놓음', expr: 'scn_act != "heir" and scn_act != "key" and scn_act != "tab"' },   // 술 한 병부터 뒤로는 쭉
    ],
    scenario: {
      label: '물려받은 정제소',
      acts: all.map((a, i) => ({
        id: a.id, label: a.label,
        ...(a.unlock ? { unlock: `story_calm and ${a.unlock}${i > 1 ? ` and elapsed >= story_day + ${N.gap}` : ''}`, minTurns: 3, onEnter: [{ set: 'story_day', expr: 'elapsed' }, ...(a.enter || [])], notify: a.notify, secret: a.secret } : {}),
        direct: a.unlock ? `{scn_turns < 1 ? ${Q(NOW)}${letterOf(a)} : ${Q(`${a.now} `)} + ${a.said ? `${said} + ` : ''}${Q(QUIET)}}` : `${a.now} ${QUIET}`,
      })),
    },
    events: [{
      id: 'story_letter', when: `scn_act == "unsold" and not story_sent and elapsed >= story_day + ${N.letter} and story_calm`, timeout: 3, effects: [{ set: 'story_sent', expr: 'true' }],
      notify: `아침 우편에 낯선 봉투가 하나 끼어 있었다 — ${COMPANY}의 이름이 찍혀 있고, 받는 사람은 친척이 아니라 매니저다. 정제소를 빚째로 인수하겠다는 제안이다. 값은 안 적혀 있고, 편한 때에 답을 달라고만 되어 있다.`,
      choices: REPLIES.map(([label, v, inject]) => ({ label, effects: [{ set: 'story_reply', expr: Q(v) }], inject: `[편지] ${inject}` })),
    }],
  };
}

module.exports = { buildStory, ACTS, REPLIES, COMPANY, HEIR, ALWAYS };
