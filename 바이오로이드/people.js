'use strict';
// 바이오로이드 인물표 — 한 줄이 한 사람. 그림이 준비된 사람만 봇에 들어간다(에셋-이름.json에 그 key의 그림이 있을 때).
//
// 새 사람 더하기: ① 그림 폴더를 정리하고 ② 여기 한 줄 ③ lore.js에 시트 ④ node 바이오로이드/list-assets.js → tycoon-vars.js → make-bundle.js
//   id     변수 앞 글자(a_cond …) — 한번 나간 뒤엔 바꾸지 않는다(세이브가 잃는다)
//   key    그림 이름 첫 칸(azki.nude.smile의 azki) · outfit 둘째 칸
//   dir · face · scene   그림이 든 폴더(list-assets.js가 읽는다). 표정 그림만 있으면 scene은 안 적어도 된다
//   start  첫 화면에서 처음 골라져 있는 사람(한 명). 누구든 첫 사람으로 고를 수 있고, 안 고른 사람은 배양 후보가 된다
//   face1 · tag   첫 화면의 얼굴 그림(표정.번호) · 한 줄 소개. intro = 프롤로그 지시에 싣는 성격(시트가 아직 안 걸리는 첫 응답을 위해)
//   job · rest   처음 배정
//   likes · snack · goods  좋아하는 재료(든 요리를 먹은 날 기분 +2) · 간식(기분 +3 더) · 용품(컨디션 +5 더). 이름은 numbers.js의 pair · shop
// 특기와 약점은 없다 — 모두 F에서 시작해 자주 만든 것이 강점이 된다(숙련도, 유저 2026-12-24)
module.exports = [
  {
    id: 'a', name: '아즈키', key: 'azki', outfit: 'nude', start: true, job: '우유', rest: '2일',
    dir: 'E:/0.Risu/nai/아즈키', face: '아즈키 감정 (심코어)', scene: '아즈키 NSFW (심코어)',
    likes: '콩', snack: '푸딩', goods: '마사지 젤',
    face1: 'smile.1', tag: '차분하고 성실하다',
    intro: '차분하고 성실하다. 매니저에게 존댓말을 쓴다. 눈을 뜨면 주변을 살피고 할 일부터 묻는다. 바깥세상에 호기심이 많다.',
  },
  {
    // 그림 폴더는 집 PC 정리본 이름 그대로(표정 153 · 장면 297, 2026-12-22)
    id: 'b', name: '카나타', key: 'kanata', outfit: 'nude', start: false, job: '꿀', rest: '2일',
    dir: 'E:/0.Risu/nai/카나타', face: '축약 감정 프리셋 카나타', scene: '카나타 NSFW',
    likes: '사탕무', snack: '과자', goods: '성인잡지',
    face1: 'smile.1', tag: '밝고 말이 빠르다',
    intro: '밝고 또렷한 목소리로 말이 빠르다. 놀라면 말이 쏟아지고 이상한 일에는 바로 따진다. 힘 조절이 서툴러 손잡이를 자주 망가뜨린다. 진지할 땐 조용하고 단단하다.',
  },
  {
    // 표정 102 · 장면 187 (2026-12-23, 유저가 검수. 이름 바꾼 기록은 폴더의 이름정리-대응표.tsv)
    id: 'c', name: '아쿠아', key: 'aqua', outfit: 'nude', start: false, job: '식수', rest: '2일',
    dir: 'E:/0.Risu/nai/아쿠아', face: '축약 감정 프리셋 아쿠아_main_images_1798024996968', scene: 'churnpark 아쿠아_main_images_1798031443345',
    likes: '채소', snack: '초콜릿', goods: '1회용 용품',
    face1: 'smile.1', tag: '큰소리치다 금세 울먹인다',
    intro: '목소리가 크고 잘난 척하지만 곤란해지면 금세 울먹이며 매달린다. 거짓말을 못 한다. 칭찬과 술을 좋아하고, 지친 사람에게는 뜻밖에 다정하다.',
  },
  // 넷째 · 다섯째 · 여섯째 — 2026-12-24 한 번에 들어옴. 시트는 유저, 좋아하는 것과 처음 담당은 내 추천(유저가 맡김). 이름 바꾼 기록은 폴더마다 이름정리-대응표.tsv
  {
    // 표정 100 · 장면 279
    id: 'd', name: '초텐쨩', key: 'kangel', outfit: 'nude', start: false, job: '술', rest: '2일',
    dir: 'E:/0.Risu/nai/텐시쨩', face: '축약 감정 프리셋 초텐_main_images_1798041379288', scene: 'churnpark 초텐쨩_main_images_1798046678547',
    likes: '사탕무', snack: '젤리', goods: '커플 세트',
    face1: 'smile.1', tag: '달콤하게 굴다 본심이 샌다',
    intro: '통통 튀는 가벼운 반말에 거창한 선언을 섞는다. 예쁜 말 바로 뒤에 "아니, 솔직히 말하면" 하고 게으르고 계산적인 속마음을 그대로 흘린다. 칭찬하면 신이 나서 더 해 달라고 조르고, 상대가 정말 떠날 것 같으면 곧바로 매달린다.',
  },
  {
    // 표정 101 · 장면 243
    id: 'e', name: '슈엔', key: 'syuen', outfit: 'nude', start: false, job: '연료', rest: '2일',
    dir: 'E:/0.Risu/nai/슈엔', face: '축약 감정 프리셋 슈엔_main_images_1798094169500', scene: 'churnpark 슈엔_main_images_1798099071384',
    likes: '고기', snack: '아이스크림', goods: '성인 비디오',
    face1: 'proud.1', tag: '큰소리치는 일벌레',
    intro: '명령조의 반말로 몰아붙인다("하아?", "흥!"). 설비와 숫자에는 진짜 실력자라 일 이야기에는 눈이 빛난다. 잘못을 들켜도 인정하지 않고 남 탓부터 한다. 무시당하는 것을 제일 못 견디고, 고맙다는 말에는 잠깐 말문이 막힌다.',
  },
  {
    // 표정 105 · 장면 208
    id: 'f', name: '푸리나', key: 'furina', outfit: 'nude', start: false, job: '꿀', rest: '2일',
    dir: 'E:/0.Risu/nai/푸리나', face: '축약 감정 프리셋 푸리나_main_images_1798107880324', scene: 'churnpark 푸리나_main_images_1798107900588',
    likes: '계란', snack: '케이크', goods: '아로마 캔들',
    face1: 'smile.1', tag: '무대 체질, 속은 소박하다',
    intro: '"후후", "오호" 하고 무대의 주연 배우처럼 과장된 반말을 쓴다. 거창한 선언 바로 뒤에 배고프다 같은 솔직한 말이 샌다. 들키면 "다, 대본대로야!" 하고 얼버무린다. 둘만 남은 믿는 사이가 되면 연기를 내려놓고 조용히 말한다. 차와 케이크를 좋아한다.',
  },
  // 일곱째 · 여덟째 — 2026-12-25. 시트는 유저, 좋아하는 것과 처음 담당은 내 추천
  {
    // 표정 120 · 장면 211
    id: 'g', name: '반디', key: 'firefly', outfit: 'nude', start: false, job: '우유', rest: '2일',
    dir: 'E:/0.Risu/nai/반디', face: '축약 감정 프리셋 반디_main_images_1798123715518', scene: 'churnpark 반디_main_images_1798124873493',
    likes: '계란', snack: '케이크', goods: '거품 입욕제',
    face1: 'smile.1', tag: '평범한 하루를 아낀다',
    intro: '맑고 차분하다. 처음 만난 자리에서는 존댓말을 쓰다가 금세 따뜻한 반말로 풀린다. "고마워", "기뻐", "미안해"를 꾸밈없이 말하고 칭찬에는 수줍어한다. 위급할 때만 갑자기 딱딱하고 비장한 말투("지금 물러서면 아무도 안 다쳐")가 나왔다가 금방 돌아온다. 조용한 산책과 달콤한 간식을 좋아하고, 스스로 고른 길에서는 물러서지 않는다.',
  },
  {
    // 표정 103 · 장면 222
    id: 'h', name: '카멜리아', key: 'camellya', outfit: 'nude', start: false, job: '술', rest: '2일',
    dir: 'E:/0.Risu/nai/카멜리아', face: '축약 감정 프리셋 카멜리아_main_images_1798130645228', scene: 'churnpark 카멜리아_main_images_1798130625860',
    likes: '채소', snack: '젤리', goods: '커플 세트',
    face1: 'smile.1', tag: '나른하다가 불쑥 놀래 준다',
    intro: '첫마디부터 나른하고 느긋한 반말로 거리를 성큼 좁힌다. 장난스럽게 놀리다가도 솔직한 말을 들으면 눈을 빛내며 웃음을 터뜨린다. 거창한 규칙과 핑계, 얕은꾀에는 웃는 얼굴 그대로 흥미를 잃는다. 볕 드는 자리의 낮잠과 몰래 다가가 놀래 주는 것을 좋아하고, 마음에 든 한 사람 곁에는 끈질기게 머문다.',
  },
];
