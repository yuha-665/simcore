'use strict';
// 🎲 휴게실 — 보유품 가운데 하루 한 판. shop.js가 주문과 배송을, 엔진의 조건 사건이 추첨과 회복을 맡는다.
// 🕹️ 놀이판(rev 67, 엔진 arcade) — 그 판을 태블릿의 [휴게실] 앱에서 구경하거나 같이 한다. 직접 두기 어려우면 대타를 맡긴다. 끝난 판의 한 줄은 game_result에 적혀 다음 글에 실린다.
//   · 회복은 그대로다 — 추첨된 날의 한 판에 이미 들어 있다. 화면의 판은 몇 판을 해도 회복이 없다.
//   · 물건마다의 종목은 SCREEN. 보드게임과 노래방 기기는 화면이 없다(유저 2027-01-01) — 글로만 논다.
//   · 사람마다의 솜씨 · 버릇 · 모습 · 한마디는 인물 파일의 play. 안 적은 사람은 PLAIN.
const G = require('./numbers').games, { join } = require('./craft'), { GOALS } = require('./live');
const Q = JSON.stringify;
const SCREEN = { cards: ['thief', 'poker'], chess: ['chess', 'omok'], board: [], darts: ['darts'], console: ['fleet', 'race', 'fight'], karaoke: [], pool: ['pool'], vr: ['fleet', 'race', 'fight'] };
// 표정 — 놀이판의 여덟 가지 얼굴에 쓸 그림(모든 사람에게 있는 표정)
const FACES = { calm: 'default', think: 'curious', hope: 'smile', tense: 'nervous', good: 'joyful', bad: 'flustered', win: 'proud', lose: 'sad' };
const PLAIN = { color: '#9cc2ff', skill: 0.5, nerve: 0.5, leak: 0.4, bluff: 0.2, fit: '균형', say: { start: ['잘 부탁해.'], good: ['됐다.'], bad: ['아…'], win: ['이겼다.'], lose: ['졌네.'], joker: ['…'] } };
const SCENES = {
  cards: [
    '도둑잡기에서 조커만 모서리가 살짝 접혀 있다. 모르는 척 카드를 섞는다.',
    '카드 탑 맨 위에 마지막 두 장을 얹으려는데 선풍기가 이쪽으로 고개를 돌린다.',
    '화려하게 카드를 섞어 보려다 소파 밑으로 하트 킹 한 장이 쏙 들어간다.',
  ],
  chess: [
    '오목판 한쪽에 바짝 몰아 둔 돌이 다섯 개인지 넷인지 손끝으로 짚어 본다.',
    '체스 말 하나가 모자라 병뚜껑을 나이트로 쓴다. 자꾸 직선으로 밀고 싶어진다.',
    '지난번에 두다 만 판을 기억대로 복원해 보니 퀸이 셋이다.',
  ],
  board: [
    '주사위가 말판 모서리에 비스듬히 걸렸다. 다시 던질지 규칙책을 뒤진다.',
    '가상 정제소를 운영하는 게임이다. 첫 칸부터 공과금 고지서가 나온다.',
    '말을 고르는데 유독 작은 트럭 하나만 페인트가 다 벗겨져 있다.',
  ],
  darts: [
    '한가운데보다 맞히기 어려운 가장 바깥의 가느다란 칸을 노린다.',
    '던지기 전에 꼭 하는 준비 동작이 갈수록 길고 거창해진다.',
    '다트판에 꽂힌 세 발이 꼭 웃는 얼굴이다. 다음 한 발로 눈썹을 그려 본다.',
  ],
  console: [
    '협동 요리 게임에서 주문이 밀리는데 가상 주방 바닥에는 양파만 잔뜩 쌓였다.',
    '레이싱 게임의 지름길을 찾았다. 결승선이 보이는데 화면에는 역주행 표시가 뜬다.',
    '캐릭터 선택 화면에서 작업복과 똑같이 생긴 의상을 발견했다.',
  ],
  karaoke: [
    '무작위 선곡을 눌렀더니 밀브룩에서 매일 듣는 가게 광고가 전주로 흐른다.',
    '마이크 시험 삼아 한 기침에 기계가 벌써 박수를 쳐 준다.',
    '듀엣곡을 골랐는데 반주보다 두 번째 마이크를 누구에게 건넬지 고르는 시간이 더 길다.',
  ],
  pool: [
    '쉬운 공을 놔두고 벽을 세 번 맞히는 길을 큐 끝으로 그려 본다.',
    '공이 주머니 끝에 딱 걸렸다. 숨을 죽이고 굴러 떨어지길 기다린다.',
    '새로 칠한 초크가 코끝에 파랗게 묻었다. 본인만 아직 모른다.',
  ],
  vr: [
    '가상 절벽 위에 놓인 널빤지를 건너려는데 발끝에는 휴게실 러그가 닿는다.',
    '가상 낚시에서 월척을 낚았다. 허공에 뜬 물고기의 크기를 두 팔로 재 본다.',
    '가상 바닷가에서 파도에 발이 젖을까 봐 자기도 모르게 바짓단을 걷어 올린다.',
  ],
};

// 카드에 실린 그림 이름 — 표정마다 같은 번호의 그림이 있는지 본다
const PICS = (() => { try { return new Set(Object.values(require('./에셋-이름.json').people).flatMap((p) => p.face)); } catch { return null; } })();

function buildGames({ people, int, Q1, SUN, folk, sale, byLevel, byRoll, faces = PICS }) {
  const text = (id, label) => ({ id, label, type: 'text', init: '', ...Q1 });
  const shelf = G.items.map((x) => ({ ...x, it: `it_${x.v}`, way: `way_${x.v}`, keep: 1 }));
  // 방송으로 먼저 받은 상자도 같은 한 종류다. 구입한 상자에 후원이 더해져도 추첨 비중은 같다.
  const goal = GOALS.findIndex(([name]) => name === '보드게임 한 상자');
  const owns = (x) => x.v === 'board' && goal >= 0 ? `(${x.it} > 0 or cast_goal > ${goal})` : `${x.it} > 0`;
  const can = (p) => `(${folk.well(p)} and date_day != ${Q(p.name)})`;
  const seats = ['game_a', 'game_b'];
  const free = `(${SUN} or holiday) and not fest and not away and vy_on == "" and not cast_on and date_on == "" and night_on == ""`;
  const vars = [
    ...shelf.flatMap((x) => [int(x.it, x.name, 0, 0, 1, Q1), int(x.way, x.name + '(오는 중)', 0, 0, 1, Q1)]),
    int('game_day', '휴게실 추첨일', -1, -1, 999999, Q1), int('game_roll', '휴게실 추첨', 0, 0, 100, Q1),
    text('game_item', '함께 노는 물건'), ...seats.map((id, i) => text(id, `놀이 참여자 ${i + 1}`)),
    int('game_scene', '놀이 장면', 0, 0, 3, Q1), { id: 'game_invite', label: '매니저 초대', type: 'bool', init: false, ...Q1 }, text('game_result', '끝난 판'),
  ];
  const derived = [
    { id: 'game_list', label: '휴게실 오락용품', expr: join(shelf.map((x) => [owns(x), Q(x.name)])) },
    { id: 'game_cond', label: '한 판 컨디션', expr: byLevel(G.cond, 'upg_lounge') },
    { id: 'game_mood', label: '한 판 기분', expr: byLevel(G.mood, 'upg_lounge') },
    { id: 'game_story', label: '놀이 한 장면', expr: shelf.reduceRight((rest, x) => `(game_item == ${Q(x.name)} ? ${byRoll(SCENES[x.v], 'game_scene')} : ${rest})`, '""') },
  ];
  const items = shelf.map((x) => ({
    var: x.way, label: x.name, icon: x.icon, group: `🎲 휴게실 오락용품 — 일요일·쉬는 공휴일에 하루 한 판 (${G.chance}%)`,
    cost: sale(x.cost), max: x.keep, button: '사기', tally: 'wk_gift',
    requires: `upg_lounge >= ${x.level} and not (${owns(x)}) and ${x.way} == 0`, requiresLabel: x.level ? `휴게실 ${x.level}단계부터 · 한 번만 구매` : '한 번만 구매',
    note: `{${owns(x)} ? "보유 중 · 컨디션 +" + game_cond + " · 기분 +" + game_mood : (${x.way} > 0 ? way_when + " 도착" : (upg_lounge < ${x.level} ? "" : "영구 · 컨디션 +" + game_cond + " · 기분 +" + game_mood))}`,
  }));
  // 추첨일은 실패해도 기록한다. 보유품이 없을 땐 난수를 쓰지 않으며 기존 사건 게이지와 무관하다.
  const events = [
    { id: 'game_draw', when: `begun and game_day != elapsed and (${free}) and game_list != "" and (${people.map(can).join(' or ')})`,
      effects: [{ set: 'game_day', expr: 'elapsed' }, { set: 'game_item', expr: '""' }, { set: 'game_roll', expr: 'rand(1, 100)' }] },
    { id: 'game_play', when: `game_roll > 0 and game_roll <= ${G.chance}`, effects: [
      { set: 'game_roll', expr: '0' }, ...folk.draw('game_item', owns, shelf),
      ...folk.draw('game_a', can), ...folk.draw('game_b', (p) => `${can(p)} and game_a != ${Q(p.name)}`),
      { set: 'game_scene', expr: 'rand(1, 3)' }, { set: 'game_invite', expr: 'game_b == "" or rand(1, 2) == 1' },
      ...folk.give(seats, 'cond', 'game_cond'), ...folk.give(seats, 'mood', 'game_mood'),
    ] },
  ];
  const players = '{game_a}{game_b != "" ? " · " + game_b : ""}', today = 'game_day == elapsed and game_item != ""';
  // 얼굴 그림 — 웃는 그림의 눈 자리를 그대로 쓴다(인연과 같은 셈). 같은 번호의 그림이 없는 표정은 그 표정의 첫 그림(번호가 01 꼴이거나 없는 것도 있다)
  // 눈 자리가 적힌 번호 가운데, 평온 말고 모든 표정에 그 번호의 그림이 있는 마지막 것을 쓴다 — 공개 카드의 라이트판은 표정을 두 장까지만 담아서,
  // 3번을 부르면 표정 다섯이 그림 대신 이모지로 나온다(make-bundle17이 두 카드에 다 있는 이름만 faces로 넘긴다). 그런 번호가 없으면 전처럼 마지막 번호
  const faceOf = (p) => { const eyes = p.eyes ? Object.entries(p.eyes) : [], held = (emo, no) => { const b = `${p.key}.${p.outfit}.${emo}.`; return !!faces && [...faces].some((a) => a.startsWith(b) && Number(a.slice(b.length)) === Number(no)); };
    const e = [...eyes].reverse().find(([no]) => Object.entries(FACES).every(([k, emo]) => k === 'calm' || held(emo, no))) || eyes.at(-1); if (!e) return {}; const pic = (emo) => { const b = `${p.key}.${p.outfit}.${emo}`, all = faces ? [...faces].filter((a) => a === b || a.startsWith(b + '.')) : []; return all.find((a) => Number(a.slice(b.length + 1)) === Number(e[0])) || all[0] || `${b}.${e[0]}`; }; return { faces: Object.fromEntries(Object.entries(FACES).map(([k, emo]) => [k, pic(emo)])), x: e[1][0], y: e[1][1] }; };
  const arcade = {
    on: true, label: '휴게실', when: today, key: 'elapsed', item: '{game_item}', seats: ['{game_a}', '{game_b}'], invite: 'game_invite', me: '매니저', stand: G.play.stand, table: G.play.table, result: 'game_result',
    closed: `{game_list == "" ? "오락용품이 아직 없어요 — [상점]에서 들이면 쉬는 날에 식구들이 꺼내 놀아요" : (game_day == elapsed ? "오늘은 다들 놀이판을 안 꺼냈어요" : ((${SUN}) or holiday ? "아직 아무도 놀이판을 안 꺼냈어요" : "식구들이 노는 날에 열려요 — 일요일과 쉬는 공휴일"))}`,
    uninvited: '오늘은 둘이서 노는 판이에요 — 손짓해 부르는 날에 낄 수 있어요', tell: '이 줄이 다음 글에 실려요',
    shelf: shelf.map((x) => ({ name: x.name, icon: x.icon, when: owns(x), games: SCREEN[x.v], ...(SCREEN[x.v].length ? {} : { note: '화면 없이 이야기로만 놀아요' }) })),
    people: people.map((p) => { const y = p.play || PLAIN; return { name: p.name, when: can(p), color: y.color, skill: y.skill ?? PLAIN.skill, ...(y.skills ? { skills: y.skills } : {}), nerve: y.nerve ?? PLAIN.nerve, leak: y.leak ?? PLAIN.leak, bluff: y.bluff ?? PLAIN.bluff, fit: y.fit || PLAIN.fit, ...(y.look ? { look: y.look } : {}), ...faceOf(p), lines: y.say || PLAIN.say }; }),
  };
  return {
    shelf, items, vars, derived, events, arcade,
    // 홈은 스물다섯 칸이 다 찼다(skin.js) — [시설] 안의 탭으로 둔다. 홈의 할 일을 누르면 바로 열린다
    tab: { id: 'play', under: 'works', label: '휴게실', icon: '🕹️', panel: 'arcade', sub: `{${today} ? game_item + " — " + game_a + (game_b != "" ? " · " + game_b : "") : (game_list == "" ? "오락용품을 들이면 열린다" : "쉬는 날에 식구들이 논다")}` },
    line: '{game_list != "" ? "휴게실 오락용품: " + game_list : ""}',
    todo: { when: today, text: `🎲 ${players} — {game_item} 한 판`, tab: 'play', tone: 'ok' },
    // 하루 마감·나들이를 눌러도 다음 날이나 다른 장소에 초대장이 따라가지 않게 한다. 끝난 판의 줄은 한 번 실리면 비운다
    onTurn: [{ set: 'game_scene', expr: '0' }, { set: 'game_result', expr: '""' }],
    directives: [
      { id: 'game_play', when: `game_scene > 0 and game_day == elapsed and (${free})`,
        text: `[휴게실 놀이] ${players} — {game_item}. {game_story} {game_invite ? "매니저에게도 같이 놀자고 손짓한다. 응할지는 매니저에게 맡긴다." : "둘이서 한 판 노는 모습이 보인다."} 승패와 반응은 성격에 맞게 그린다. 회복은 이미 반영됐다.` },
      // 태블릿에서 끝난 판 — 이긴 쪽과 진 쪽은 이 줄 그대로. 매니저가 대타를 세웠어도 매니저가 둔 판이다
      { id: 'game_result', when: 'game_result != "" and game_day == elapsed',
        text: '[휴게실 결과] 방금 휴게실에서 끝난 판 — {game_result} 이 결과 그대로 이어 간다. 승패와 숫자를 바꾸지 않고, 이긴 사람과 진 사람의 반응을 성격에 맞게 짧게 보여 준다.' },
    ],
  };
}

module.exports = { buildGames, SCENES, SCREEN, FACES, PLAIN };
