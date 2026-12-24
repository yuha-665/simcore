// 바이오로이드 타이쿤 번들 — 스키마(tycoon-vars.js 산출물) + 로어북(lore.js) 한 벌.
//
//   node 바이오로이드/tycoon-vars.js  → 바이오로이드-스키마.json
//   node 바이오로이드/make-bundle.js  → 바이오로이드-번들.json   ← 리수 💾 [번들 넣기]
//
// - 전체 번들(simcoreBundle 1)은 카드 로어북을 통째로 바꾼다 — 새 카드에 처음 넣는 용도.
//   리수에서 로어북을 고쳤으면 번들을 다시 넣지 말고 스키마만 🧾 JSON 관리자로 바꾼다(README).
// - 정규식은 싣지 않는다 — regex 키가 없으면 카드 정규식을 안 건드린다(금지 #15, 아틀리에 실사고).
// - 항목 모양은 리수 내보내기와 같게. id는 comment에서 만든 고정 uuid — 다시 만들어도 같은 파일이 나온다.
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
// 리수가 내보내는 항목의 키 (베리디아 원본 번들에서 확인 — 폴더 없는 항목)
const ENTRY_KEYS = ['key', 'comment', 'content', 'mode', 'insertorder', 'alwaysActive', 'secondkey', 'selective', 'useRegex', 'bookVersion', 'id'];
const entry = (e) => ({
  key: e.key || '', comment: e.comment, content: e.content, mode: 'normal', insertorder: e.insertorder,
  alwaysActive: !!e.alwaysActive, secondkey: '', selective: false, useRegex: false, bookVersion: 2, id: uuidOf(e.comment),
});
function build() {
  // ⚙simcore = 키가 절대 안 걸리는 보관함(어댑터 schemaLoreEntry와 같은 값) — 스키마는 글 그대로 싣는다
  const schemaEntry = {
    key: ' __simcore_never__', comment: '⚙simcore', content: JSON.stringify(SCHEMA), mode: 'normal', insertorder: 0,
    alwaysActive: false, secondkey: '', selective: false, useRegex: false, bookVersion: 2, id: uuidOf('⚙simcore'),
  };
  return { simcoreBundle: 1, id: 'bioroid-tycoon', rev: 23, name: '바이오로이드 타이쿤', lorebook: [schemaEntry, ...LORE.map(entry)] };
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
const wrongShape = lb.filter((l) => J(Object.keys(l).sort()) !== J([...ENTRY_KEYS].sort()));
ok('항목 키 모양 = 리수 내보내기', wrongShape.length === 0, wrongShape.map((l) => l.comment).join(', ') || `${lb.length}개`);
const crew = (SCHEMA.schedule?.crew || []).map((m) => `🧬 ${m.label}`);
const names = ['🌍 세계', ...crew, '🌡️ 바이오로이드의 몸', '🏭 정제소', '🏘 밀브룩', ...LORE.filter((l) => l.comment.includes(' 밀브룩 — ')).map((l) => l.comment), '📜 통신판매·채권'];
const missing = names.filter((n) => !lb.some((l) => l.comment === n));
const keyed = lb.filter((l) => l.comment !== '⚙simcore' && !l.alwaysActive);
ok('로어북 — 세계 · 정제소 · 밀브룩 · 채권 + 봇에 있는 사람의 시트, 낱말로 거는 것은 키가 있다',
  missing.length === 0 && LORE.length === names.length && keyed.length === 2 + 4 + crew.length && keyed.every((l) => l.key.trim()),
  missing.length ? '없음: ' + missing.join(', ') : keyed.map((l) => `${l.comment}[${l.key}]`).join(' '));
const blank = LORE.filter((e) => !String(e.content).trim()).map((e) => e.comment);
ok('빈 시트가 없다 (lore.js에 채운다)', blank.length === 0, blank.join(', '));
// 세계 = 설계 §1의 사용자 원문 그대로 (고쳐 쓰면 안 되는 글)
const design = fs.readFileSync(__P('../docs/design-바이오로이드-타이쿤.md'), 'utf8');
const m = design.match(/세계관 \(사용자 작성[^\n]*\n\s*\n```\n([\s\S]*?)\n```/);
const world = lb.find((l) => l.comment === '🌍 세계');
ok('🌍 세계 = 설계 §1 원문 그대로', !!m && !!world && world.content === m[1], m ? `${m[1].length}자` : '설계에서 원문을 못 찾음');
ok('두 번 만들어도 같은 파일 (id 고정)', J(build()) === J(bundle), '');

if (bad) { console.log(`\n❗ ${bad}건 — 저장하지 않는다`); process.exit(1); }
const OUT = __P('바이오로이드-번들.json');
fs.writeFileSync(OUT, JSON.stringify(bundle, null, 2) + '\n');
console.log(`\n저장: 바이오로이드-번들.json (${(fs.statSync(OUT).size / 1024).toFixed(1)}KB, 로어북 ${lb.length}항목) ← 💾 [번들 넣기]`);
