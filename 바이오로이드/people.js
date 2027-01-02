'use strict';
// 바이오로이드 인물표 — 한 사람이 파일 하나(인물/<이름>.js). 그림이 준비된 사람만 봇에 들어간다(에셋-이름.json에 그 key의 그림이 있을 때).
//
// 새 사람 더하기: ① 그림 폴더를 정리하고 ② 인물/_틀.js를 복사해 채운다 ③ node 바이오로이드/list-assets.js --person <key> → pull-card-lore.js <원본 카드 경로> → tycoon-vars.js → make-bundle.js → make-test-saves.js
//   다른 파일은 안 고친다 — 상태창 탭 · 배정 · 배양 후보와 배양비 · 메신저 방 · 방송 · 업적이 저절로 따라온다. 빠뜨린 칸은 tycoon-vars.js의 자체 시험이 이름을 댄다
// 차례는 id 차례다(a, b, c …). 특기와 약점은 없다 — 모두 F에서 시작해 자주 만든 것이 강점이 된다(숙련도, 유저 2026-12-24)
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '인물');
const list = fs.readdirSync(DIR).filter((f) => f.endsWith('.js') && !f.startsWith('_')).map((f) => require(path.join(DIR, f)));
module.exports = list.sort((a, b) => a.id.length - b.id.length || (a.id < b.id ? -1 : 1));
