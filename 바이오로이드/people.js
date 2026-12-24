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
];
