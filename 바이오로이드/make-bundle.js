// 바이오로이드 타이쿤 번들 — 스키마(tycoon-vars.js 산출물) + 유저 카드의 로어북(카드-로어북.json) 한 벌.
//
//   node 바이오로이드/tycoon-vars.js     → 바이오로이드-스키마.json
//   node 바이오로이드/pull-card-lore.js  → 카드-로어북.json   (카드에서 로어북을 고쳤을 때만)
//   node 바이오로이드/make-bundle.js     → 바이오로이드-번들.json   ← 리수 💾 [번들 넣기]
//
// - 로어북은 유저 카드의 것을 폴더째 그대로 싣는다(rev 68부터). 전에는 lore.js를 실어서, 카드에 넣으면 폴더와 유저가 쓴 글이 사라졌다(2027-01-02).
//   lore.js는 시트의 출처(인물/<이름>.js → 톡방의 사람됨)와 한국어 초안으로 남는다 — 인물 시트가 카드와 어긋나면 여기서 멈춘다.
// - 전체 번들(simcoreBundle 1)은 카드 로어북을 통째로 바꾼다 — 새 카드에 처음 넣는 용도.
//   하던 카드는 스키마만 🧾 JSON 관리자로 바꾼다(README) — 사본을 뜬 뒤에 카드에서 고친 글은 번들에 없다.
// - 정규식은 싣지 않는다 — regex 키가 없으면 카드 정규식을 안 건드린다(금지 #15, 아틀리에 실사고).
// - 로어북 항목은 카드의 것 그대로(id · 폴더 · 차례). ⚙simcore의 id만 comment에서 만든 고정 uuid — 다시 만들어도 같은 파일이 나온다.
// - 번들 id·rev는 다음 판을 넣을 때 플러그인이 기준 지문을 대조하는 열쇠(v1.25.0) — 판을 올릴 때 rev만 올린다.
const fs = require('fs');
const crypto = require('crypto');
const __P = (...p) => require('path').resolve(__dirname, ...p);
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const { validateSchema } = globalThis.__SC.require('validate');

let bad = 0;
const ok = (name, cond, got = '') => {
  console.log(`  ${cond ? '✓' : '❗'} ${name}${got !== '' && got != null ? ' → ' + got : ''}`);
  if (!cond) bad++;
};
const J = (x) => JSON.stringify(x);

const SCHEMA_TEXT = fs.readFileSync(__P('바이오로이드-스키마.json'), 'utf8');
const SCHEMA = JSON.parse(SCHEMA_TEXT);
let LORE = [];
// 그림이 있는 사람(스키마의 에셋 팩)의 시트만
const inBot = (e) => !e.person || (SCHEMA.assets?.packs || []).some((k) => k.slots?.[0]?.values?.includes(e.person));
try { LORE = require('./lore').filter(inBot); } catch (e) { console.log(`  (lore.js를 못 읽음: ${e.message})`); }

/** comment → 고정 uuid (v4 모양) */
function uuidOf(s) {
  const h = crypto.createHash('sha1').update(`bioroid-tycoon:${s}`).digest('hex');
  const v = (8 + (parseInt(h[16], 16) & 3)).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${v}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
// 리수가 내보내는 항목의 키 (베리디아 원본 번들과 유저 카드에서 확인 — folder는 폴더 안의 항목만, 폴더 항목에는 useRegex가 없다)
const ENTRY_KEYS = ['key', 'comment', 'content', 'mode', 'insertorder', 'alwaysActive', 'secondkey', 'selective', 'useRegex', 'bookVersion', 'id', 'folder'];
// 유저 카드의 로어북 — pull-card-lore.js가 떠 온 사본(⚙simcore 빼고 전부, 폴더 포함)
const CARD = JSON.parse(fs.readFileSync(__P('카드-로어북.json'), 'utf8'));
const bare = (t) => String(t ?? '').replace(/[\s\uFE0F]/g, ''), text = (l) => String(l?.content ?? '').replace(/\r/g, '').trim();
function build() {
  // ⚙simcore = 키가 절대 안 걸리는 보관함(어댑터 schemaLoreEntry와 같은 값) — 스키마는 글 그대로 싣는다
  const schemaEntry = {
    key: ' __simcore_never__', comment: '⚙simcore', content: JSON.stringify(SCHEMA), mode: 'normal', insertorder: 0,
    alwaysActive: false, secondkey: '', selective: false, useRegex: false, bookVersion: 2, id: uuidOf('⚙simcore'),
  };
  return { simcoreBundle: 1, id: 'bioroid-tycoon', rev: 68, name: '바이오로이드 타이쿤', lorebook: [schemaEntry, ...CARD.map((l) => ({ ...l }))] };
}

console.log('━━ 바이오로이드 번들 ━━');
const bundle = build();
const lb = bundle.lorebook;
ok('번들 형식 — simcoreBundle 1 · id · 로어북 · 정규식 없음',
  bundle.simcoreBundle === 1 && /^[A-Za-z0-9_-]{3,40}$/.test(bundle.id) && Array.isArray(lb) && lb.length > 1 && !('regex' in bundle) && !('regexAdd' in bundle),
  `항목 ${lb.length}`);
const sc = lb.filter((l) => l.comment === '⚙simcore');
const v = validateSchema(JSON.parse(sc[0]?.content || '{}'));
ok('⚙simcore 하나 — 스키마 그대로 · 검증 오류 0 · 경고 0 · 절대 안 걸리는 키',
  sc.length === 1 && sc[0].content === JSON.stringify(SCHEMA) && v.errors.length === 0 && v.warnings.length === 0
    && sc[0].key === ' __simcore_never__' && sc[0].alwaysActive === false,
  J({ n: sc.length, e: v.errors.length, w: v.warnings.length }));
const wrongShape = lb.filter((l) => typeof l.comment !== 'string' || typeof l.content !== 'string' || !['normal', 'folder'].includes(l.mode) || Object.keys(l).some((k) => !ENTRY_KEYS.includes(k)));
ok('항목 키 모양 = 리수 내보내기', wrongShape.length === 0, wrongShape.map((l) => l.comment).join(', ') || `${lb.length}개`);
const folders = CARD.filter((l) => l.mode === 'folder'), stray = CARD.filter((l) => l.mode !== 'folder' && l.folder && !folders.some((f) => f.key === l.folder)), twice = CARD.filter((l, i) => CARD.findIndex((x) => x.id === l.id) !== i);
ok('카드 로어북 — 폴더째 그대로. 폴더 밖을 가리키는 항목 · 겹치는 id · 스키마 항목이 없다',
  CARD.length > 0 && !stray.length && !twice.length && !CARD.some((l) => String(l.comment).startsWith('⚙simcore')),
  stray.length || twice.length ? [...stray, ...twice].map((l) => l.comment).join(', ') : folders.map((f) => `📁${f.comment} ${CARD.filter((l) => l.folder === f.key).length}`).join(' · ') || '폴더 없음');
// 사람마다 시트 하나 — 제목은 🧬 + 이름(카드에서는 띄어쓰기가 섞여 있다). 글은 lore.js(인물/<이름>.js의 sheet)와 같아야 한다: 그 글이 톡방의 사람됨으로도 나간다(talk.js)
const people = SCHEMA.schedule?.crew || [], sheets = CARD.filter((l) => l.mode !== 'folder' && bare(l.comment).startsWith('🧬')), sheetOf = (name) => sheets.filter((l) => bare(l.comment) === bare(`🧬${name}`));
const noSheet = people.filter((m) => sheetOf(m.label).length !== 1).map((m) => m.label), extra = sheets.filter((l) => !people.some((m) => bare(l.comment) === bare(`🧬${m.label}`))).map((l) => l.comment);
ok('카드 로어북 — 봇에 있는 사람마다 시트가 하나씩, 남는 시트가 없다', !noSheet.length && !extra.length, noSheet.length || extra.length ? J({ 없음: noSheet, 남음: extra }) : `${sheets.length}명`);
const drift = people.filter((m) => { const a = sheetOf(m.label)[0], b = LORE.find((l) => l.comment === `🧬 ${m.label}`); return a && b && text(a) !== text(b); }).map((m) => m.label);
ok('인물 시트 — 카드와 lore.js가 같다 (다르면 카드 것으로 인물/<이름>.js를 맞춘다)', !drift.length, drift.join(', ') || `${people.length}명`);
const crew = (SCHEMA.schedule?.crew || []).map((m) => `🧬 ${m.label}`);
const names = ['🌍 세계', ...crew, '🌡️ 바이오로이드의 몸', '🏭 정제소', '🏘 밀브룩', ...LORE.filter((l) => l.comment.includes(' 밀브룩 — ')).map((l) => l.comment), '📜 통신판매·채권'];
const missing = names.filter((n) => !LORE.some((l) => l.comment === n));
const keyed = LORE.filter((l) => !l.alwaysActive);
ok('lore.js — 세계 · 정제소 · 밀브룩 · 채권 + 봇에 있는 사람의 시트, 낱말로 거는 것은 키가 있다',
  missing.length === 0 && LORE.length === names.length && keyed.length === 2 + 4 + crew.length && keyed.every((l) => String(l.key || '').trim()),
  missing.length ? '없음: ' + missing.join(', ') : keyed.map((l) => `${l.comment}[${l.key}]`).join(' '));
const blank = LORE.filter((e) => !String(e.content).trim()).map((e) => e.comment);
ok('빈 시트가 없다 (lore.js에 채운다)', blank.length === 0, blank.join(', '));
// 세계 = 설계 §1의 사용자 원문 그대로 (고쳐 쓰면 안 되는 글)
const design = fs.readFileSync(__P('../docs/design-바이오로이드-타이쿤.md'), 'utf8');
const m = design.match(/세계관 \(사용자 작성[^\n]*\n\s*\n```\n([\s\S]*?)\n```/);
const world = LORE.find((l) => l.comment === '🌍 세계');
ok('lore.js의 🌍 세계 = 설계 §1 원문 그대로', !!m && !!world && world.content === m[1], m ? `${m[1].length}자` : '설계에서 원문을 못 찾음');
ok('두 번 만들어도 같은 파일 (id 고정)', J(build()) === J(bundle), '');

if (bad) { console.log(`\n❗ ${bad}건 — 저장하지 않는다`); process.exit(1); }
const OUT = __P('바이오로이드-번들.json');
fs.writeFileSync(OUT, JSON.stringify(bundle, null, 2) + '\n');
console.log(`\n저장: 바이오로이드-번들.json (${(fs.statSync(OUT).size / 1024).toFixed(1)}KB, 로어북 ${lb.length}항목) ← 💾 [번들 넣기]`);
