// 지침이 낡지 않게 (2026-12-25) — 지침은 없어서보다 낡아서 문제가 된다. 두 달 사이 SKILL.md는 기준 판 · 모듈 수 · 탭 수 · 시험 수가 전부 틀린 채 50KB로 자라,
// 부를 때마다 1만 5천 토큰을 먹었다. 사람이 기억해서 맞추던 것 가운데 기계가 볼 수 있는 것은 여기서 본다.
const fs = require('fs'), path = require('path');
const R = (...p) => path.resolve(__dirname, '..', ...p), read = (...p) => fs.readFileSync(R(...p), 'utf8');
const SK = '.claude/skills/simcore';
let pass = 0, fail = 0;
const ck = (n, ok, x = '') => { if (ok) pass++; else { fail++; console.log(`FAIL ${n}${x ? ` → ${x}` : ''}`); } };
const word = (t, k) => new RegExp(`(?<![\\w])${k}(?![\\w])`).test(t);

const src = read('simcore.plugin.js');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const need = (n) => globalThis.__SC.require(n);

const skill = read(SK, 'SKILL.md'), schema = read(SK, 'references/schema.md'), editorDoc = read(SK, 'references/editor.md'), incidents = read(SK, 'references/incidents.md');
const sources = read('SOURCES.md'), log = read('docs/업데이트-기록.md'), adapter = read('adapter/risu-plugin.js');

// ── 뼈대는 짧게 ── 넘으면 상한을 올리지 말고, 사연은 incidents.md · 기록은 업데이트-기록.md로 보낸다
const kb = Buffer.byteLength(skill) / 1024;
ck('SKILL.md는 12KB 안', kb <= 12, `${kb.toFixed(1)}KB`);

// ── 금지 번호 ── 코드 주석과 설계 문서가 번호로 부른다
const inSkill = [...skill.slice(skill.indexOf('## 하면 안 되는 것')).matchAll(/^(\d+)\. /gm)].map((m) => +m[1]);
const inBook = [...incidents.matchAll(/^## (\d+)\. /gm)].map((m) => +m[1]);
ck('금지 번호가 1부터 차례대로고, 사연 문서와 짝이 맞는다', inSkill.length > 20 && inSkill.every((n, i) => n === i + 1) && inSkill.join() === inBook.join(), `${inSkill.length} / ${inBook.length}`);
const called = new Set([...`${adapter}\n${fs.readdirSync(R('core')).map((f) => read('core', f)).join('\n')}`.matchAll(/(?:금지|규칙) ?#(\d+)/g)].map((m) => +m[1]));
ck('코드가 부르는 금지 번호가 다 있다', [...called].every((n) => inSkill.includes(n)), [...called].filter((n) => !inSkill.includes(n)).join());

// ── 가리키는 문서가 있다 ──
const links = [...skill.matchAll(/\]\((references\/[^)]+)\)/g)].map((m) => m[1]);
ck('SKILL.md의 링크가 다 열린다', links.length > 5 && links.every((l) => fs.existsSync(R(SK, l))), links.filter((l) => !fs.existsSync(R(SK, l))).join());
const paths = [...new Set([...`${skill}\n${sources}`.matchAll(/`((?:docs|core|adapter|tools|test|테스트|바이오로이드|설원|베리디아|얼헌|아틀리에)\/[^`*\s]+\.(?:md|js))`/g)].map((m) => m[1]))];
ck('적힌 파일이 다 있다', paths.length > 25 && paths.every((p) => fs.existsSync(R(p))), paths.filter((p) => !fs.existsSync(R(p))).join(' · '));

// ── 모듈 지도 = build.js ──
const CORE = eval(/const CORE = (\[[^\]]+\])/.exec(read('build.js'))[1]);
const mapped = [...sources.slice(sources.indexOf('## 모듈 지도'), sources.indexOf('서로 부를 때')).matchAll(/^\| `([\w-]+)` \|/gm)].map((m) => m[1]);
ck('SOURCES.md의 모듈 지도가 build.js의 CORE와 같다', [...CORE].sort().join() === [...mapped].sort().join(), `빠짐 ${CORE.filter((m) => !mapped.includes(m)).join()} · 남음 ${mapped.filter((m) => !CORE.includes(m)).join()}`);

// ── 스키마 칸 ── 검사기와 칸 표가 아는 이름은 schema.md에도 있다
const V = need('validate').KNOWN_KEYS, F = need('fields').FIELDS, miss = [];
for (const [s, ks] of Object.entries(V)) for (const [k] of ks) if (!word(schema, k)) miss.push(`${s}.${k}`);
for (const [s, v] of Object.entries(F)) for (const { k } of v.f) if (!word(schema, k)) miss.push(`${s}.${k}`);
ck('칸 표와 아는 키가 schema.md에 다 적혀 있다', !miss.length, miss.join(' · '));

// ── 편집기 탭 ──
const tabs = [.../const TABS = \[([\s\S]*?)\n\s*\];/.exec(read('core/editor.js'))[1].matchAll(/\['(\w+)',\s*'([^']+)'/g)].map((m) => [m[1], m[2]]);
const noTab = tabs.filter(([k, l]) => !new RegExp(`^\\| \`${k}\` \\| ${l.replace(/[·.]/g, '.')}`, 'm').test(editorDoc));
ck('편집기 탭이 editor.md 표에 다 있다', tabs.length > 15 && !noTab.length, noTab.map(([k]) => k).join());

// ── 탭 AI 창구 · 버튼 글자 (2026-12-28) ── v1.9.28에 화면을 갈아엎은 뒤에도 옛 버튼 이름이 석 달 남아 있었고, 업적부터 신문까지 네 창구가 표에 없었다
const section = (from) => { const i = editorDoc.indexOf(`\n## ${from}`); return i < 0 ? '' : editorDoc.slice(i + 1, (editorDoc.indexOf('\n## ', i + 4) + 1 || editorDoc.length + 1) - 1); };
const slices = [.../\nconst TAB_SLICES = \{([\s\S]*?)\n\};/.exec(read('core/editor.js'))[1].matchAll(/^  (\w+): \{ keys:/gm)].map((m) => m[1]);
const sliceRows = section('AI 내보내기/가져오기').split('\n').filter((l) => l.startsWith('| `')).map((l) => l.split('|')[1]).join(' ');
const noSlice = slices.filter((k) => !sliceRows.includes(`\`${k}\``));
ck('탭 AI 창구가 editor.md 표에 다 있다', slices.length > 20 && !noSlice.length, noSlice.join());
const screen = ['editor', 'fieldform', 'fields', 'diagnose', 'fight'].map((f) => read('core', `${f}.js`)).join('\n').replace(/\\'/g, "'");
const labels = [...new Set([...section('탭별 주요 필드').matchAll(/`([^`\n]+)`/g)].map((m) => m[1]))].filter((l) => /[가-힣]/.test(l) && !/[|=×]|\.md$/.test(l));   // 형식 설명(이름 | 가중치) · 식 · 문서 이름은 버튼이 아니다
const gone = labels.filter((l) => l.replace(/^\[(.*)\]$/, '$1').replace(/^\+ /, '').split(/N(?=[가-힣])| — |\//).map((x) => x.trim()).some((x) => x.length > 1 && !screen.includes(x)));
ck('editor.md 「탭별 주요 필드」의 버튼 글자가 화면에 있다', labels.length > 80 && !gone.length, gone.join(' · '));

// ── 업데이트 기록 ── 지금 판이 맨 위, 번호는 내려가기만, 옛 판이 안 사라졌다
const ver = /^\/\/@version (\S+)$/m.exec(adapter)[1], vers = [...`${log}\n${read('docs/업데이트-기록-v0.md')}`.matchAll(/^## v([\d.]+)/gm)].map((m) => m[1]);
const num = (v) => v.split('.').reduce((a, x, i) => a + Number(x) * [1e8, 1e4, 1][i], 0);
ck('지금 판의 기록이 맨 위에 있다', vers[0] === ver, `기록 v${vers[0]} · 플러그인 v${ver}`);
ck('판 번호가 내려가기만 한다', vers.every((v, i) => !i || num(v) <= num(vers[i - 1])), vers.find((v, i) => i && num(v) > num(vers[i - 1])));
ck('옮겨 온 옛 기록 340판이 그대로 있다', vers.length >= 340, String(vers.length));
ck('기록이 플러그인 머리말로 돌아오지 않았다', !/^\/\/+ ── v\d/m.test(src), '');

console.log(`test-guide: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
