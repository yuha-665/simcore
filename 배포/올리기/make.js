// 아카라이브에 올릴 때 쓰는 도우미를 만든다.
//   node 배포/올리기/make.js
// 원고를 읽어 그림 자리를 찾고, 올릴 파일에 순서대로 번호를 붙여 복사하고,
// 올린 그림의 주소를 끼워 완성본을 만들어 주는 화면(아카-올리기.html)을 쓴다.
// 원고를 고쳤으면 다시 돌린다. 자리를 못 찾거나 파일이 없으면 멈춘다.
'use strict';
const fs = require('fs');
const path = require('path');

const HERE = __dirname;
const REL = path.join(HERE, '..');
const CLIPS = path.join(REL, '가이드북', '짤');
const OUT_DIR = '올릴파일';

const POSTS = [
  { id: '1-VN편-가이드', name: 'VN편 가이드', src: '가이드북/VN편-초안.html' },
  { id: '2-v1.60.0-공지', name: 'v1.60.0 업데이트 공지', src: '아카라이브-v1.60.0-업데이트.html' },
];

// webp의 가로/세로 비 — 도구가 "이 자리 그림이 아닌 것 같다"를 알리는 데 쓴다
function ratio(file) {
  const b = fs.readFileSync(file), t = b.toString('latin1', 12, 16);
  let w, h;
  if (t === 'VP8X') { w = 1 + b.readUIntLE(24, 3); h = 1 + b.readUIntLE(27, 3); }
  else if (t === 'VP8L') { const n = b.readUInt32LE(21); w = 1 + (n & 0x3fff); h = 1 + ((n >>> 14) & 0x3fff); }
  else if (t === 'VP8 ') { w = b.readUInt16LE(26) & 0x3fff; h = b.readUInt16LE(28) & 0x3fff; }
  else throw new Error(`webp가 아닙니다 — ${file}`);
  return +(w / h).toFixed(3);
}

const plain = (s) => s.replace(/<[^>]+>/g, '').replace(/&middot;/g, '·').replace(/&rarr;/g, '→').replace(/&mdash;/g, '—').trim();

function readPost(post) {
  let html = fs.readFileSync(path.join(REL, post.src), 'utf8').replace(/\r\n/g, '\n');
  html = html.replace(/<!--[\s\S]*?-->\n?/g, '');
  const slots = [];
  const links = [];
  const media = (file, desc, before, after) => {
    slots.push({ file, desc, before, after });
    return `%%M${slots.length - 1}%%`;
  };
  // 가이드: <img … src="짤/이름.webp"> 다음 줄이 설명
  html = html.replace(/<img\b[^>]*\bsrc="짤\/([^"]+)"[^>]*>(\s*<p\b[^>]*font-size:12px[^>]*>([\s\S]*?)<\/p>)?/g,
    (_, file, cap, text) => media(file, plain(text || ''), '', cap || ''));
  // 공지: <p …>[스샷: 설명 — 가이드북/짤/이름.webp]</p> — 줄째 바뀌므로 자리표시자가 남지 않는다
  html = html.replace(/(<p\b[^>]*>)\[스샷: ([\s\S]*?) — 가이드북\/짤\/([^\]]+)\]<\/p>/g,
    (_, open, desc, file) => media(file, plain(desc), open, '</p>'));
  // 공지: 문장 끝의 [링크: 이름] — 주소가 없으면 그 문단을 뺀다
  html = html.replace(/[ \t]*<p\b[^>]*>(?:(?!<\/p>)[\s\S])*?\[링크: ([^\]]+)\](?:(?!<\/p>)[\s\S])*?<\/p>\n?/g, (para, name) => {
    links.push({ name, para: para.replace(`[링크: ${name}]`, '%%A%%') });
    return `%%L${links.length - 1}%%`;
  });
  const left = html.match(/\[스샷|\[링크|\[영상|짤\//);
  if (left) throw new Error(`${post.src}: 못 바꾼 자리가 남았습니다 — ${html.slice(left.index, left.index + 60)}`);
  if (!slots.length) throw new Error(`${post.src}: 그림 자리를 하나도 못 찾았습니다`);
  slots.forEach((s, i) => {
    if (!fs.existsSync(path.join(CLIPS, s.file))) throw new Error(`${post.src}: 파일이 없습니다 — 짤/${s.file}`);
    s.ratio = ratio(path.join(CLIPS, s.file));
    s.up = `${String(i + 1).padStart(2, '0')}-${s.file}`;
  });
  return { id: post.id, name: post.name, html, slots, links };
}

const posts = POSTS.map(readPost);

for (const p of posts) {
  const dir = path.join(HERE, OUT_DIR, p.id);
  fs.mkdirSync(path.join(dir, 'mp4'), { recursive: true });
  // 순서가 바뀌었을 때 옛 번호가 남지 않게, 이 도구가 만드는 꼴의 파일만 지운다
  for (const d of [dir, path.join(dir, 'mp4')]) {
    for (const f of fs.readdirSync(d)) if (/^\d\d-.+\.(webp|mp4)$/.test(f)) fs.unlinkSync(path.join(d, f));
  }
  // mp4는 리포에 안 실리므로 이 PC에 있을 때만. 정지 그림은 mp4가 없으니 번호가 비지 않게 그림을 그대로 넣는다
  const mp4 = (s) => path.join(CLIPS, 'mp4', s.file.replace(/\.webp$/, '.mp4'));
  const hasMp4 = p.slots.some((s) => fs.existsSync(mp4(s)));
  for (const s of p.slots) {
    const webp = path.join(CLIPS, s.file);
    fs.copyFileSync(webp, path.join(dir, s.up));
    if (!hasMp4) continue;
    if (fs.existsSync(mp4(s))) fs.copyFileSync(mp4(s), path.join(dir, 'mp4', s.up.replace(/\.webp$/, '.mp4')));
    else fs.copyFileSync(webp, path.join(dir, 'mp4', s.up));
  }
  if (!hasMp4) fs.rmdirSync(path.join(dir, 'mp4'));
}

const data = JSON.stringify({ dir: OUT_DIR, posts }).replace(/</g, '\\u003c');
const page = fs.readFileSync(path.join(HERE, '화면-틀.txt'), 'utf8').replace('/*DATA*/null', () => data);
fs.writeFileSync(path.join(HERE, '아카-올리기.html'), page);
for (const p of posts) console.log(`${p.name}: 그림 ${p.slots.length}자리 · 링크 ${p.links.length}자리 → ${OUT_DIR}/${p.id}`);
