// 바이오로이드 · 배경 그림 이름 목록 — 이 PC의 정리본 폴더들을 읽어 에셋-이름.json을 쓴다.
// 생성기(tycoon-vars.js)는 이 파일만 읽는다 — 그림 폴더가 없는 PC에서도 생성기가 돈다.
// 읽을 폴더는 인물표(people.js)의 dir · face · scene. 폴더가 없는 인물은 건너뛴다 — 그 사람은 봇에 안 들어간다.
//
//   node 바이오로이드/list-assets.js [배경 폴더 …]   (안 적으면 정제소 · 밀브룩 · 추가 세 폴더)
const fs = require('fs');
const path = require('path');
const PEOPLE = require('./people');

const BG = process.argv.length > 2 ? process.argv.slice(2) : ['E:/0.Risu/nai/배경 webp (심코어)', 'E:/0.Risu/nai/밀브룩 배경 webp (심코어)', 'E:/0.Risu/nai/추가 배경 webp (심코어)'];
const OUT = path.join(__dirname, '에셋-이름.json');
// 확장자는 알려진 그림 확장자만 뗀다 — 범용 `\.[a-z0-9]+$`는 끝 번호(.3)까지 먹는다 (금지 #11)
const IMG = /\.(png|jpe?g|gif|webp|avif|bmp)$/i;
// 그림 이름은 모두 소문자다. 대문자가 든 것(Missionary_Cum.1)은 이름을 아직 안 고친 원본이라 뺀다 — 실으면 카드에 없는 이름을 모델이 부른다 (아쿠아 2026-12-25)
const names = (dir) => {
  if (!fs.existsSync(dir)) return null;
  const all = fs.readdirSync(dir).filter((f) => IMG.test(f)).map((f) => f.replace(IMG, '')).sort(), raw = all.filter((n) => /[A-Z]/.test(n));
  if (raw.length) console.log(`⚠ 이름을 안 고친 그림 ${raw.length}장은 뺀다 — ${raw.slice(0, 3).join(', ')} … (${path.basename(dir)})`);
  return all.filter((n) => !raw.includes(n));
};

const out = { people: {} };
for (const p of PEOPLE) {
  const face = names(path.join(p.dir, p.face)), scene = p.scene ? names(path.join(p.dir, p.scene)) : null;   // 장면 그림이 아직 없는 사람은 scene을 안 적는다 — 표정만으로 들어간다
  if (!face?.length) { console.log(`${p.name}: 표정 폴더가 없어 건너뜀 (${path.join(p.dir, p.face)})`); continue; }
  const stray = [...face, ...(scene || [])].filter((n) => !n.startsWith(`${p.key}.${p.outfit}.`));
  if (stray.length) console.log(`⚠ ${p.name}: 이름이 ${p.key}.${p.outfit}. 으로 시작하지 않는 그림 ${stray.length}장 — ${stray.slice(0, 3).join(', ')}`);
  out.people[p.key] = { face, scene: scene || [] };
  console.log(`${p.name}: 표정 ${face.length}장 · 장면 ${(scene || []).length}장`);
}
// 처음부터 있는 사람의 그림을 못 읽으면 쓰지 않는다 — 폴더가 없는 PC에서 돌려 목록을 날리지 않게
const lost = PEOPLE.filter((p) => p.start && !out.people[p.key]);
if (lost.length) { console.log(`❗ ${lost.map((p) => p.name).join(', ')}의 그림 폴더를 못 읽음 — 저장하지 않는다`); process.exit(1); }
const found = BG.map((d) => [d, names(d)]);
for (const [d, n] of found) console.log(n ? `배경 ${n.length}장 (${d})` : `⚠ 배경 폴더가 없다 (${d})`);
const bg = found.some(([, n]) => n) ? found.flatMap(([, n]) => n || []).sort() : null, twice = bg ? bg.filter((n, i) => n === bg[i - 1]) : [];
if (twice.length) console.log(`⚠ 폴더끼리 같은 이름 ${twice.length}장 — ${twice.slice(0, 3).join(', ')}`);
if (bg) out.bg = [...new Set(bg)]; else console.log('배경 폴더가 없어 배경 목록은 뺀다');
fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
console.log(`배경 ${bg ? out.bg.length : 0}장 → 에셋-이름.json`);
