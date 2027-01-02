// 유저 카드의 로어북을 떠 온다 → 카드-로어북.json. 번들(make-bundle.js)이 싣는 글은 이 사본이다 — lore.js가 아니다.
//
//   node 바이오로이드/pull-card-lore.js <리수 캐릭터의 metadata.json | 💾 [번들 내보내기]로 받은 전체 번들.json>
//   (이 PC의 리스바드: E:\0.Risu\RisuBard-v0.9.34-win-x64\save\characters\바이오로이드 타이쿤\metadata.json)
//
// - 카드는 읽기만 한다. 폴더와 차례까지 그대로 뜨고, ⚙simcore와 프로필(⚙simcore:…)만 뺀다 — 스키마는 tycoon-vars.js가 만든다.
// - 까닭(2027-01-02): 번들이 lore.js(한국어 옛 글 · 폴더 없음)를 싣고 있어서, 유저 카드에 [번들 넣기]를 하자 폴더 넷과 유저가 쓴 글이 통째로 바뀌었다.
//   카드의 로어북이 정본이다(유저가 영어로 옮기고 폴더로 정리한다). 카드에서 로어북을 고쳤으면 이것부터 돌리고 make-bundle.js를 돌린다.
// - 비공개 저장소에만 둔다 — 공개판에 안 싣는 사람의 시트가 들어 있다. 공개용 17인판은 make-bundle17.js가 따로 짓는다.
const fs = require('fs'), path = require('path');
const OUT = path.resolve(__dirname, '카드-로어북.json'), src = process.argv[2];
if (!src) { console.log('쓰는 법: node 바이오로이드/pull-card-lore.js <metadata.json | 전체 번들.json>'); process.exit(1); }
const j = JSON.parse(fs.readFileSync(src, 'utf8'));
const all = Array.isArray(j.globalLore) ? j.globalLore : (j.simcoreBundle === 1 && Array.isArray(j.lorebook) ? j.lorebook : null);
if (!all) throw new Error('리수 캐릭터(globalLore)도 심코어 전체 번들(simcoreBundle 1)도 아니다');
const lore = all.filter((l) => l && typeof l === 'object' && !String(l.comment ?? '').startsWith('⚙simcore')).map((l) => ({ ...l }));
if (!lore.length) throw new Error('로어북이 비어 있다');
const lost = lore.filter((l) => l.folder && !lore.some((f) => f.mode === 'folder' && f.key === l.folder));
if (lost.length) throw new Error(`폴더를 못 찾는 항목: ${lost.map((l) => l.comment).join(', ')}`);

// 지난 사본과 무엇이 달라졌나 — 제목으로만 말한다
const name = (l) => `${l.mode === 'folder' ? '📁' : ''}${l.comment}`, body = (l) => JSON.stringify({ ...l, id: undefined });
const old = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : [], was = new Map(old.map((l) => [name(l), l]));
const added = lore.filter((l) => !was.has(name(l))).map(name), gone = old.filter((l) => !lore.some((x) => name(x) === name(l))).map(name), changed = lore.filter((l) => was.has(name(l)) && body(was.get(name(l))) !== body(l)).map(name);
const folders = lore.filter((l) => l.mode === 'folder');
fs.writeFileSync(OUT, JSON.stringify(lore, null, 2) + '\n');
console.log(`카드-로어북.json — ${lore.length}개 (폴더 ${folders.length}: ${folders.map((f) => `${f.comment} ${lore.filter((l) => l.folder === f.key).length}`).join(' · ') || '없음'})`);
console.log(old.length ? `지난 사본에서: 새로 ${added.length}${added.length ? ` [${added.join(', ')}]` : ''} · 없어짐 ${gone.length}${gone.length ? ` [${gone.join(', ')}]` : ''} · 바뀜 ${changed.length}${changed.length ? ` [${changed.join(', ')}]` : ''}` : '처음 뜬 사본');
console.log('이어서: node 바이오로이드/make-bundle.js');
