'use strict';
// 새 사람 틀 — 이 파일을 복사해 <이름>.js로 저장하고 채운다. 밑줄로 시작하는 파일은 안 읽으니 이 파일은 그대로 둔다.
// 채운 뒤: node 바이오로이드/list-assets.js --person <key> → pull-card-lore.js <원본 카드 경로> → tycoon-vars.js → make-bundle.js → make-test-saves.js. 빠뜨린 칸은 tycoon-vars.js가 이름을 댄다.
module.exports = {
  // 표정 ?장 · 장면 ?장
  id: '',            // 변수 앞 글자. 다음 글자를 쓴다(h 다음은 i). 이 차례로 화면에 선다. 한번 나간 뒤엔 바꾸지 않는다(세이브가 잃는다)
  name: '',
  key: '',           // 그림 이름 첫 칸 — azki.nude.smile.1의 azki
  outfit: 'nude',    // 그림 이름 둘째 칸
  start: false,      // 첫 화면에서 처음 골라져 있는 사람(한 명뿐 — 아즈키)
  job: '우유',       // 처음 담당 — 우유 · 꿀 · 술 · 식수 · 연료 · 농장
  rest: '2일',       // 처음 쉬는 날 수 — 0일 ~ 3일
  dir: 'E:/0.Risu/nai/', face: '', scene: '',   // 그림 폴더와 그 안의 표정 · 장면 폴더(list-assets.js가 읽는다). 표정 그림만 있으면 scene은 안 적어도 된다
  likes: '',         // 좋아하는 재료 — 콩 · 계란 · 사탕무 · 채소 · 고기. 든 요리를 먹은 날 기분이 더 오른다
  snack: '',         // 좋아하는 간식 · goods 좋아하는 용품 — 이름은 numbers.js의 shop
  goods: '',
  face1: 'smile.1',  // 첫 화면의 얼굴 그림(표정.번호)
  eyes: { 2: [50, 21], 3: [50, 21] },   // 후원 컷인이 얼굴을 맞출 자리 — 웃는 그림(smile.번호)의 두 눈 사이, 그림의 [가로 %, 세로 %]. 끝엣것을 기본으로 쓴다
  tag: '',           // 첫 화면의 한 줄 소개
  intro: '',         // 첫 응답에 싣는 성격과 말투 — 시트가 아직 안 걸리는 첫 장면을 위해 서너 문장

  // 메신저 — 시트의 말투 줄이 길면 voice에 단체방에서도 잘리지 않게 짧게 적는다. hello는 방이 처음 열릴 때 오는 톡
  voice: '',
  hello: '',
  // 다른 식구의 생일 전날 이 사람이 귀띔하는 톡. {day_next}에 '카나타 생일'처럼 들어간다
  eve: '',

  // 인연 — 단계(낯섦 · 친숙 · 친애 · 연모 · 상애)마다의 태도 다섯 줄(말투와 거리만), 다음 단계로 가는 둘만의 장면 넷(무슨 일이 있는지만 두세 문장. 대사 · 매니저의 반응 · 시각은 적지 않는다), 그때 부르는 톡 넷.
  // 통째로 안 적으면 bond.js의 기본 글을 쓴다
  bond: { manner: ['', '', '', '', ''], scene: ['', '', '', ''], call: ['', '', '', ''] },

  // 스스로 켜는 방송(live.js) — 한 주에 하루, 기분이 좋으면 제 방송을 켠다. shows 하고 싶은 것 둘(live.js의 SHOWS에 있는 이름, 심야 방송은 빼고), say 그날 아침에 보내는 톡 둘(shows와 같은 차례. 저녁 7시, ASMR이면 밤 10시). 통째로 안 적으면 live.js의 AIR_PLAIN을 쓴다
  air: { shows: ['', ''], say: ['', ''] },

  // 데이트와 찾아오기(date.js) — love 가 보고 싶어 하는 곳(numbers.js date.cost에 있는 이름), date 둘이 다닐 때의 모습 한 줄, day 낮에 찾아오는 까닭 둘, night 밤에 방으로 오는 까닭 둘, morn 같이 맞는 아침. 무슨 일이 있는지만 — 매니저의 반응은 적지 않는다. 통째로 안 적으면 date.js의 PLAIN을 쓴다
  out: { love: '', date: '', day: ['', ''], night: ['', ''], morn: '' },

  // 서약(vow.js) — scene 반지를 받는 모습(무슨 일이 있는지만 두세 문장, 이름을 넣는다), wear 반지를 낀 뒤에 생긴 버릇 한 줄(이름은 안 넣는다). 대사와 매니저의 반응은 적지 않는다. 통째로 안 적으면 vow.js의 PLAIN을 쓴다
  vow: { scene: '', wear: '' },

  // 송년회(yearend.js) — 상을 받는 모습 한 줄(이름은 안 넣는다. 종이로 접은 메달을 목에 건다). 대사와 매니저의 반응은 적지 않는다. 안 적으면 yearend.js의 PLAIN을 쓴다
  prize: '',

  // 식구 사이의 사건(folk.js) — envy 매니저가 다른 사람과 가까워진 것을 봤을 때, tiff 다른 식구와 다툰 뒤, alone 매니저와 오래 이야기를 못 했을 때, cook 요리 대결에서, gift 책상에 놓아 두는 작은 것. 겉으로 보이는 모습 한두 문장씩(대사와 매니저의 반응은 적지 않는다. 가볍게 — 무섭거나 어둡게 가지 않는다).
  // talk = 톡 둘: 다툰 날({other} = 다툰 상대, 조사는 {other:이/가}처럼), 약속한 나들이를 재촉할 때. 통째로 안 적으면 folk.js의 PLAIN을 쓴다
  kin: { envy: '', tiff: '', alone: '', cook: '', gift: '', talk: ['', ''] },

  // 날씨(weather.js) — 장마가 시작한 날 · 가뭄이 든 날 · 폭설이 온 날의 모습 한 줄씩. 통째로 안 적으면 weather.js의 PLAIN을 쓴다
  wx: { rain: '', dry: '', snow: '' },

  // 게임 방법 — 장면마다 [표정, 할 말]. 말은 이 사람 말투로, 내용은 guide.js의 plain대로. 한 장면은 세 문장 안쪽
  // {debt_say} · {start_job} · {start_need}는 지금 값으로 채워진다. 쓰는 줄은 백틱으로 감싼다. 아래 것은 난이도에 맞게 저절로 바뀐다:
  //   ${RENT} 한 주 이자 · ${GROW} 둘째 배양비 · ${BONUS} 첫 주문의 웃돈 · ${WHEN} 시세가 바뀌는 때(달마다 · 일요일마다) · ${IF('이자랑 ')} 이자가 없는 난이도에서는 빠지는 말 · ${T.…} 숫자표
  // '목표'의 셋째 칸은 이자가 없는 난이도(평화)에서 하는 말이다
  guide: ({ GROW, RENT, BONUS, WHEN, IF, T }) => ({
    '읽는 법': ['smile', ''],
    '목표': ['determined', `{debt_say}cr · ${RENT}`, '{debt_say}cr'],
    '하루와 한 주': ['smile', ''],
    '같이 일하기': ['smile', ''],
    '빨리 가기': ['curious', ''],
    '상태창': ['smile', ''],
    '태블릿': ['proud', ''],
    '담당과 쉬는 날': ['determined', `${T.body.rest}`],
    '생산품과 숙련도': ['proud', '{start_job}'],
    '식단과 밭': ['joyful', ''],
    '장터': ['curious', `${IF('이자랑 ')} · ${WHEN} · ${BONUS}`],
    '첫 납품': ['determined', '{start_job} · {start_need}'],
    '통신판매': ['curious', ''],
    '공과금': ['worried', ''],
    '새 식구와 투자': ['curious', `${GROW} · ${T.tank.need.grow[0]}`],
    '달력과 명절': ['smile', ''],
    '인연': ['embarrassed', ''],
    '그 밖의 재미': ['joyful', ''],
    '첫날에 할 일': ['smile', ''],
  }),

  // 놀이판(games.js) — 휴게실 게임의 솜씨와 버릇(0~1), 게임기 속 모습, 판에서 하는 말(이 사람 말투로 한 줄씩, start · good · bad는 둘씩).
  //   skill 모든 종목의 솜씨 · skills 종목마다(omok chess thief poker darts pool fleet race fight, 안 적은 종목은 skill) · nerve 겁 없음 · leak 얼굴에 드러남 · bluff 거짓 표정 · fit 함대(균형 · 주포 · 실드 · 편대 · 미사일)
  //   look은 게임기 속 모습 — hair 머리 색 · style 머리 모양(twin · long · pony · short) · suit 옷 · trim 줄 · skin 살색 · deco 장식. 통째로 안 적으면 games.js의 PLAIN을 쓴다
  play: { color: '#9cc2ff', skill: 0.5, nerve: 0.5, leak: 0.4, bluff: 0.2, fit: '균형',
    look: { hair: '#2a2230', style: 'long', suit: '#3b3550', trim: '#f4e3ea', skin: '#ffe0cf' },
    say: { start: ['', ''], good: ['', ''], bad: ['', ''], win: [''], lose: [''], joker: [''] } },

  // 로어북 — 카드에 쓴 시트 그대로. 고치면 카드와 같이. voice가 비었으면 메신저가 말투 줄(Speech: 또는 성격:)을 읽는다
  loreKey: '',       // 이 시트를 부르는 말 — '반디, Firefly'처럼 쉼표로
  sheet: ``,
};
