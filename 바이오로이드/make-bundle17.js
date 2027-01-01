// 공개 배포용 17인판 번들 — 20인 봇의 지금 소스에서 지난 공개본에 있는 사람만 골라 스키마를 새로 짓고, 나머지 로어북은 지난 공개본 그대로 둔다.
//
//   node 바이오로이드/make-bundle17.js <내보낼 폴더> "<변경 내역 — 줄바꿈은 \n>" [지난 번들, 기본 ../simcore-bots/bioroid/update.json]
//
// 지난 번들의 rev + 1로 update.json과 바이오로이드-17인-스키마.json을 쓴다. 공개 저장소에는 안 올린다 — 올리는 것은 유저가 말할 때.
// rev 65 소스로 돌리면 공개된 r2의 스키마와 글자까지 같다 (2027-01-01 확인).
const fs = require('fs'), path = require('path');
const [, , out, note, last = path.resolve(__dirname, '../../simcore-bots/bioroid/update.json')] = process.argv;
if (!out || !note) { console.log('쓰는 법: node 바이오로이드/make-bundle17.js <내보낼 폴더> "<변경 내역>" [지난 번들]'); process.exit(1); }
const b = JSON.parse(fs.readFileSync(last, 'utf8')), entry = b.lorebook.find((e) => e.comment === '⚙simcore'), old = JSON.parse(entry.content);
const all = require('./people'), people = all.filter((p) => old.schedule.crew.some((c) => c.label === p.name));
if (people.length !== old.schedule.crew.length) throw new Error(`지난 번들의 사람 ${old.schedule.crew.length}명 가운데 ${people.length}명만 소스에 있다`);
// 그림 이름은 지난 공개본의 것 — 이미 나간 카드에 들어 있는 그림만 부른다
const pics = (p, kind) => old.assets.packs.find((k) => k.id === `${p.key}_${kind}`).slots[2].values;
const S = require('./schema').buildSchema(people, Object.fromEntries(people.map((p) => [p.key, { face: pics(p, 'face'), scene: pics(p, 'scene') }])));
S.checks = old.checks; S.setup = old.setup;   // 카드가 내보낸 스키마에만 있는 빈 칸 — 없으면 차례가 달라진다
const text = JSON.stringify(S), gone = all.filter((p) => !people.includes(p) && (text.includes(p.name) || new RegExp(`\\b${p.key}`, 'i').test(text)));
if (gone.length) throw new Error(`안 실은 사람이 남았다: ${gone.map((p) => p.name).join(', ')}`);
const v = require('../core/validate').validateSchema(S);
if (v.errors.length || v.warnings.length) throw new Error(`검증 오류 ${v.errors.length} · 경고 ${v.warnings.length}: ${JSON.stringify([...v.errors, ...v.warnings][0])}`);
b.rev += 1; b.note = note.replace(/\\n/g, '\n');
entry.content = JSON.stringify({ ...S, meta: { ...S.meta, bundleUpdate: { ...old.meta.bundleUpdate, rev: b.rev } } });
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'update.json'), JSON.stringify(b, null, 2));
fs.writeFileSync(path.join(out, '바이오로이드-17인-스키마.json'), JSON.stringify(S, null, 2) + '\n');
console.log(`r${b.rev} · ${people.length}명 · 로어북 ${b.lorebook.length}개 → ${out}`);
