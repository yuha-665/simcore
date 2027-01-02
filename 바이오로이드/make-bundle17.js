// 공개 배포용 17인판 번들 — 원본 봇의 지금 소스에서 지난 공개본에 있는 사람만 골라 스키마를 새로 짓고, 나머지 로어북은 지난 공개본 그대로 둔다.
//
//   node 바이오로이드/make-bundle17.js <내보낼 폴더> "<변경 내역 — 줄바꿈은 \n>" [지난 번들, 기본 ../simcore-bots/bioroid/update.json]
//
// 지난 번들의 rev + 1로 update.json과 바이오로이드-17인-스키마.json을 쓴다. 공개 저장소에는 안 올린다 — 올리는 것은 유저가 말할 때.
// rev 65 소스로 돌리면 공개된 r2의 스키마와 글자까지 같다 (2027-01-01 확인).
// 공개본의 로어북 글이 유저 카드의 사본(카드-로어북.json)과 달라졌으면 끝에 알린다 — 공개본은 지난 글 그대로 나가고, 옮길지는 유저가 정한다.
const fs = require('fs'), path = require('path');
const [, , out, note, last = path.resolve(__dirname, '../../simcore-bots/bioroid/update.json')] = process.argv;
if (!out || !note) { console.log('쓰는 법: node 바이오로이드/make-bundle17.js <내보낼 폴더> "<변경 내역>" [지난 번들]'); process.exit(1); }
const b = JSON.parse(fs.readFileSync(last, 'utf8')), entry = b.lorebook.find((e) => e.comment === '⚙simcore'), old = JSON.parse(entry.content);
const all = require('./people'), people = all.filter((p) => old.schedule.crew.some((c) => c.label === p.name));
if (people.length !== old.schedule.crew.length) throw new Error(`지난 번들의 사람 ${old.schedule.crew.length}명 가운데 ${people.length}명만 소스에 있다`);
// 그림 이름은 지난 공개본의 것 — 이미 나간 카드에 들어 있는 그림만 부른다
const pics = (p, kind) => old.assets.packs.find((k) => k.id === `${p.key}_${kind}`).slots[2].values;
// 놀이판이 번호로 부르는 얼굴도 이미 나간 카드 둘(일반판 · 라이트판)에 다 있는 것만 — 라이트판은 표정을 두 장(1 · 2)까지만 담았고,
// 지난 공개본이 번호로 부르던 그림(인연의 웃는 얼굴)만 더 남겼다(배포 폴더 모바일-라이트의 조립 안내). 올리기 전에 진짜 카드의 그림 이름과 한 번 대 본다
const faces = new Set(Object.values(require('./에셋-이름.json').people).flatMap((p) => p.face).filter((a) => { const n = a.match(/\.(\d+)$/); return !n || Number(n[1]) <= 2 || entry.content.includes(`"${a}"`); }));
// 공개 r5의 배양비 표는 20번째까지다. 원본에서만 늘어난 식구의 비용은 이 판에 붙이지 않는다.
const S = require('./schema').buildSchema(people, Object.fromEntries(people.map((p) => [p.key, { face: pics(p, 'face'), scene: pics(p, 'scene') }])), { faces, growSlots: 19 });
const stray = (S.arcade?.people || []).flatMap((w) => Object.values(w.faces || {})).filter((a) => !faces.has(a));
if (stray.length) throw new Error(`놀이판이 공개 카드에 없는 얼굴 그림을 부른다: ${[...new Set(stray)].slice(0, 5).join(', ')}`);
S.checks = old.checks; S.setup = old.setup;   // 카드가 내보낸 스키마에만 있는 빈 칸 — 없으면 차례가 달라진다
// '네 정제소라니까'처럼 지난 공개본에도 있던 낱말 속의 '소라'만 예외로 둔다.
// 이름으로 시작하는 말이나 새로 붙여 쓴 이름은 막는다.
const text = JSON.stringify(S), hasName = (name) => {
  if (!text.includes(name)) return false;
  if (!entry.content.includes(name) || !/^[가-힣]+$/.test(name)) return true;
  return text.match(/[가-힣]+/g).some((word) => word.includes(name) && (word.startsWith(name) || !entry.content.includes(word)));
};
const gone = all.filter((p) => !people.includes(p) && (hasName(p.name) || new RegExp(`\\b${p.key}`, 'i').test(text)));
if (gone.length) throw new Error(`안 실은 사람이 남았다: ${gone.map((p) => p.name).join(', ')}`);
const v = require('../core/validate').validateSchema(S);
if (v.errors.length || v.warnings.length) throw new Error(`검증 오류 ${v.errors.length} · 경고 ${v.warnings.length}: ${JSON.stringify([...v.errors, ...v.warnings][0])}`);
b.rev += 1; b.note = note.replace(/\\n/g, '\n');
entry.content = JSON.stringify({ ...S, meta: { ...S.meta, bundleUpdate: { ...old.meta.bundleUpdate, rev: b.rev } } });
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'update.json'), JSON.stringify(b, null, 2));
fs.writeFileSync(path.join(out, '바이오로이드-17인-스키마.json'), JSON.stringify(S, null, 2) + '\n');
console.log(`r${b.rev} · ${people.length}명 · 로어북 ${b.lorebook.length}개 → ${out}`);
// 유저 카드에서 고친 글이 공개본에 아직 없나 — 사람 시트는 공개판에 있는 사람 것만 본다
const bare = (t) => String(t ?? '').replace(/[\s\uFE0F]/g, ''), body = (l) => String(l?.content ?? '').replace(/\r/g, '').trim(), plain = (l) => l && l.mode !== 'folder' && !String(l.comment).startsWith('⚙simcore');
const card = JSON.parse(fs.readFileSync(path.resolve(__dirname, '카드-로어북.json'), 'utf8')).filter(plain), shown = (l) => !bare(l.comment).startsWith('🧬') || people.some((p) => bare(l.comment) === bare(`🧬${p.name}`));
const pub = b.lorebook.filter(plain), differs = pub.filter((l) => { const o = card.find((x) => bare(x.comment) === bare(l.comment)); return o && body(o) !== body(l); }).map((l) => l.comment);
const onlyCard = card.filter((l) => shown(l) && !pub.some((x) => bare(x.comment) === bare(l.comment))).map((l) => l.comment), onlyPub = pub.filter((l) => !card.some((x) => bare(x.comment) === bare(l.comment))).map((l) => l.comment);
if (differs.length || onlyCard.length || onlyPub.length) console.log(`⚠ 공개본의 로어북이 유저 카드와 다르다 — 글이 다름 [${differs.join(', ')}] · 카드에만 [${onlyCard.join(', ')}] · 공개본에만 [${onlyPub.join(', ')}]. 공개본은 지난 글 그대로 나간다`);
else console.log(`로어북 — 공개본의 글 ${pub.length}개가 유저 카드와 같다`);
