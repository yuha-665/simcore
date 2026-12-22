// 아즈키 · 배경 그림 이름 목록 — 이 PC의 정리본 세 폴더를 읽어 에셋-이름.json을 쓴다.
// 생성기(tycoon-vars.js)는 이 파일만 읽는다 — 그림 폴더가 없는 PC에서도 생성기가 돈다.
// 그림을 다시 정리했으면 이것만 다시 돌리고 생성기를 돌린다.
//
//   node 바이오로이드/list-assets.js [표정 폴더] [장면 폴더] [배경 폴더]
const fs = require('fs');
const path = require('path');

const ROOT = 'E:/0.Risu/nai/아즈키';
const FACE = process.argv[2] || path.join(ROOT, '아즈키 감정 (심코어)');
const SCENE = process.argv[3] || path.join(ROOT, '아즈키 NSFW (심코어)');
const BG = process.argv[4] || 'E:/0.Risu/nai/배경 webp (심코어)';
// 확장자는 알려진 그림 확장자만 뗀다 — 범용 `\.[a-z0-9]+$`는 끝 번호(.3)까지 먹는다 (금지 #11)
const IMG = /\.(png|jpe?g|gif|webp|avif|bmp)$/i;

const names = (dir) => fs.readdirSync(dir).filter((f) => IMG.test(f)).map((f) => f.replace(IMG, '')).sort();
const out = { face: names(FACE), scene: names(SCENE), bg: names(BG) };
fs.writeFileSync(path.join(__dirname, '에셋-이름.json'), JSON.stringify(out, null, 1) + '\n');
console.log(`표정 ${out.face.length}장 · 장면 ${out.scene.length}장 · 배경 ${out.bg.length}장 → 에셋-이름.json`);
