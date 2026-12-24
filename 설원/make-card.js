// 설원 카드 한 벌 — 스키마 + 로어북 + 그림 + 소리를 charx 하나로 묶는다. 리수에서 그 파일만 임포트하면 끝.
//
//   node 설원/make-card.js [내보낼 경로]     (안 적으면 E:/0.Risu/내봇/눈 속의 난로.charx)
//
// - 그림과 소리는 이 PC의 정리본 폴더(바이오로이드와 같은 것)에서 그대로 가져온다. 리포에는 안 싣는다.
// - 배경은 스키마가 부를 수 있는 것만 — vn.bg의 낱말 표를 다 펼친 이름과 폴더를 대조한다.
// - charx = card.json + assets/* 의 ZIP. module.risum 없이도 리수가 card.json에서 로어북을 읽는다(characterCards.ts).
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const R = path.resolve(__dirname, '..');
const NAI = 'E:/0.Risu/nai/';
const OUT = process.argv[2] || 'E:/0.Risu/내봇/눈 속의 난로.charx';
const src = fs.readFileSync(path.join(R, 'simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const { validateSchema } = globalThis.__SC.require('validate');

const S = JSON.parse(fs.readFileSync(path.join(__dirname, '설원-스키마.json'), 'utf8'));
const CARD = require('./card');
let bad = 0;
const ok = (name, cond, got = '') => { console.log(`  ${cond ? '✓' : '❗'} ${name}${got !== '' ? ' → ' + got : ''}`); if (!cond) bad++; };

const v = validateSchema(S);
ok('스키마 오류 0 · 경고 0', !v.errors.length && !v.warnings.length, [...v.errors, ...v.warnings].map((e) => `${e.path}: ${e.msg}`).slice(0, 5).join(' / '));

// ── 그림과 소리 모으기
const IMG = /\.(png|jpe?g|webp)$/i;
const dirNames = (d) => (fs.existsSync(d) ? fs.readdirSync(d) : []);
const files = new Map();   // 이름(확장자 없이) → { file, ext }
const add = (dir, want) => { for (const f of dirNames(dir)) { const m = /^(.*)\.(webp|png|jpe?g|mp3)$/i.exec(f); if (m && want(m[1]) && !files.has(m[1])) files.set(m[1], { file: path.join(dir, f), ext: m[2].toLowerCase() }); } };

const faces = new Set();
for (const p of S.assets.packs) { let n = ['']; for (const s of p.slots) n = n.flatMap((a) => s.values.map((x) => (a ? a + p.sep : '') + x)); n.forEach((x) => faces.add(x)); }
add(NAI + '아즈키/아즈키 감정 (심코어)', (n) => faces.has(n) || faces.has(n.replace(/\.\d+$/, '')));
const missFace = [...faces].filter((n) => ![...files.keys()].some((k) => k === n || k.replace(/\.\d+$/, '') === n));
ok('팩의 표정마다 그림이 있다', !missFace.length, missFace.length ? missFace.join(', ') : `${faces.size}표정 ${files.size}장`);

const bg = S.vn.bg, words = (x) => (typeof x === 'string' ? [x] : x.map((w) => w.word));
const places = [...new Set(Object.values(bg.places).flatMap(words))], times = (bg.times || []).map((t) => t.word), weathers = [...new Set(Object.values(bg.weather || {}).flatMap(words))];
const wantBg = new Set(places.flatMap((p) => [`bg.${p}`, ...times.flatMap((t) => [`bg.${p}.${t}`, ...weathers.map((w) => `bg.${p}.${t}.${w}`)])]));
const n0 = files.size;
for (const d of ['배경 webp (심코어)', '밀브룩 배경 webp (심코어)', '추가 배경 webp (심코어)']) add(NAI + d, (n) => wantBg.has(n));
const missBg = places.flatMap((p) => (files.has(`bg.${p}`) ? [] : times.flatMap((t) => weathers.map((w) => `bg.${p}.${t}.${w}`)).filter((n) => !files.has(n))));   // 부를 이름마다 — 하나라도 없으면 다른 그림으로 샌다
ok('배경 낱말마다 그림이 있다', !missBg.length, missBg.join(', ') || `${places.length}곳 ${files.size - n0}장`);

const sounds = [...Object.keys(S.vn.fx?.sound || {}), ...(S.vn.bgm || []).map((b) => b.name)];
for (const d of ['바이오로이드/소리', '바이오로이드/소리/배경음악']) add(path.join(R, d), (n) => sounds.includes(n));
const missSe = sounds.filter((n) => !files.has(n));
ok('소리가 다 있다', !missSe.length, missSe.join(', ') || `${new Set(sounds).size}개`);

// 스키마가 직접 부르는 그림(게임 방법 · 상태창) — 번호 없이 적어도 된다
const called = (S.vn.guide || []).map((g) => g.img).filter(Boolean);
const missCall = called.filter((n) => ![...files.keys()].some((k) => k === n || k.replace(/\.\d+$/, '') === n));
ok('게임 방법의 그림이 다 있다', !missCall.length, missCall.join(', ') || `${called.length}장`);

// ── card.json
const assets = [], zipItems = [];
for (const [name, { file, ext }] of [...files].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
  const inZip = `assets/other/${ext === 'mp3' ? 'audio' : 'image'}/${name}.${ext}`;
  assets.push({ type: 'x-risu-asset', uri: 'embeded://' + inZip, name: `${name}.${ext}`, ext });   // 이름에 확장자까지 — 유저가 손으로 넣은 카드와 같은 모양
  zipItems.push([inZip, fs.readFileSync(file)]);
}
const icon = files.get(CARD.icon);
ok('카드 얼굴 그림', !!icon, CARD.icon);
if (icon) { const p = `assets/icon/image/main.${icon.ext}`; assets.push({ type: 'icon', uri: 'embeded://' + p, name: 'main', ext: icon.ext }); zipItems.push([p, fs.readFileSync(icon.file)]); }
const lore = (e) => ({ keys: e.key ? e.key.split(',').map((x) => x.trim()) : [''], content: e.content, extensions: {}, enabled: true, insertion_order: e.order ?? 100, constant: !!e.always, selective: false, name: e.comment, comment: e.comment, case_sensitive: false, use_regex: false, mode: 'normal' });
const entries = [
  { ...lore({ comment: '⚙simcore', content: JSON.stringify(S), order: 0 }), keys: ['__simcore_never__'] },
  ...CARD.lore.map(lore),
];
const card = { spec: 'chara_card_v3', spec_version: '3.0', data: {
  name: CARD.name, description: CARD.desc, personality: '', scenario: '', first_mes: CARD.first, mes_example: '', creator_notes: CARD.notes, system_prompt: '', post_history_instructions: '', alternate_greetings: [],
  character_book: { scan_depth: 5, token_budget: 999999, recursive_scanning: false, extensions: {}, entries }, tags: [], creator: '', character_version: CARD.version,
  extensions: { risuai: { bias: [], viewScreen: 'none', customScripts: [], triggerscript: [], utilityBot: false, backgroundHTML: '', additionalText: '', vits: {}, lowLevelAccess: false, defaultVariables: '', largePortrait: false } },
  group_only_greetings: [], nickname: '', source: [], creation_date: 0, modification_date: 0, assets } };
zipItems.push(['card.json', Buffer.from(JSON.stringify(card), 'utf8')]);

if (bad) { console.log(`\n❗ ${bad}건 — 저장하지 않는다`); process.exit(1); }

// ── ZIP (그림은 이미 눌려 있어 그대로 담고 글만 누른다). 크기를 머리에 적는다 — 리수는 흘려 읽는다(fflate Unzip)
const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = t[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }; })();
const parts = [], central = []; let at = 0;
for (const [name, data] of zipItems) {
  const nm = Buffer.from(name, 'utf8'), deflate = name.endsWith('.json'), body = deflate ? zlib.deflateRawSync(data, { level: 9 }) : data, crc = CRC(data);
  const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(deflate ? 8 : 0, 8); h.writeUInt16LE(0, 10); h.writeUInt16LE(0x5b98, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nm.length, 26); h.writeUInt16LE(0, 28);
  const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 30); c.writeUInt32LE(at, 42);
  parts.push(h, nm, body); central.push(c, nm); at += 30 + nm.length + body.length;
}
const cd = Buffer.concat(central), end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(zipItems.length, 8); end.writeUInt16LE(zipItems.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(at, 16);
fs.writeFileSync(OUT, Buffer.concat([...parts, cd, end]));
console.log(`\n저장: ${OUT} (${(fs.statSync(OUT).size / 1048576).toFixed(1)}MB, 그림 · 소리 ${files.size}개, 로어북 ${entries.length}항목)`);
