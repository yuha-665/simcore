const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.27.0 동적 시트 (core/sheet.js, 설계 docs/design-동적-시트.md, 계획 docs/plans/2026-11-27-동적-시트.md)
//
// 마크(⟦시트:이름⟧)를 단 시트마다 채팅별 "지금 달라진 점" 칸 — 원본은 안 바뀐다.
//  ① 설정·검증·마커·렌더·CBS 다듬기 (작업 1)
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC;
const sheet = SC.require('sheet');

const R = []; const ck = (n, c, x = '') => R.push([c, n, x]);
const J = (x) => JSON.stringify(x);
const collect = () => { const errs = [], warns = []; return { errs, warns, err: (p, m) => errs.push(`${p} ${m}`), warn: (p, m) => warns.push(`${p} ${m}`) }; };
const errsOf = (schema) => { const c = collect(); sheet.validateSheets(schema, c); return c.errs; };
const effErrs = (rule) => { const c = collect(); sheet.validateSheetEffect(rule, '$.e', c); return c.errs; };

// ═══════════════ ① 설정·검증·마커·렌더·CBS 다듬기 ═══════════════
{
  // ── 마커 ──
  ck('마커 찾기', J(sheet.findMarkers('앞\n⟦시트:리비아⟧\n뒤')) === J(['리비아']), J(sheet.findMarkers('앞\n⟦시트:리비아⟧\n뒤')));
  ck('닫는 괄호 없는 꼴은 마커가 아니다', J(sheet.findMarkers('⟦시트:리비아')) === '[]', '');
  ck('빈 이름은 마커가 아니다', J(sheet.findMarkers('⟦시트:⟧')) === '[]', '');
  ck('24자까지는 마커', J(sheet.findMarkers(`⟦시트:${'가'.repeat(24)}⟧`)) === J(['가'.repeat(24)]), '');
  ck('25자는 마커가 아니다', J(sheet.findMarkers(`⟦시트:${'가'.repeat(25)}⟧`)) === '[]', '');
  ck(':가 든 이름은 마커가 아니다', J(sheet.findMarkers('⟦시트:a:b⟧')) === '[]', '');
  ck('앞뒤 공백 있는 이름은 마커가 아니다', J(sheet.findMarkers('⟦시트: 리비아⟧ ⟦시트:리비아 ⟧')) === '[]', '');
  ck('상태창 마커 ⟦simcore:12⟧는 시트 마커가 아니다', J(sheet.findMarkers('⟦simcore:12⟧')) === '[]', '');
  ck('여럿은 나온 순서, 같은 이름은 하나', J(sheet.findMarkers('⟦시트:a⟧ x ⟦시트:b⟧ y ⟦시트:a⟧')) === J(['a', 'b']), '');
  ck('hasSheetMarker 참/거짓 (연달아 불러도 같다 — g 정규식 lastIndex)', sheet.hasSheetMarker('⟦시트:a⟧') && sheet.hasSheetMarker('⟦시트:a⟧') && !sheet.hasSheetMarker('⟦시트:a') && !sheet.hasSheetMarker(null), '');

  ck('바꾸기 — 마커 줄이 렌더 글로', sheet.replaceMarkers('A\n⟦시트:a⟧\nB', (id) => `[${id}]`) === 'A\n[a]\nB', '');
  ck('바꾸기 — 빈 글이면 마커 줄째 사라진다', sheet.replaceMarkers('A\n⟦시트:a⟧\nB', () => '') === 'A\nB', J(sheet.replaceMarkers('A\n⟦시트:a⟧\nB', () => '')));
  ck('바꾸기 — 줄 안의 마커는 그 자리만', sheet.replaceMarkers('이름 ⟦시트:a⟧', () => 'X') === '이름 X', '');
  ck('바꾸기 — 줄 안 마커를 지우면 끝 공백도 정리', sheet.replaceMarkers('이름 ⟦시트:a⟧', () => '') === '이름', '');
  ck('바꾸기 — CRLF 줄도 줄째 사라진다', sheet.replaceMarkers('A\r\n⟦시트:a⟧\r\nB', () => '') === 'A\r\nB', J(sheet.replaceMarkers('A\r\n⟦시트:a⟧\r\nB', () => '')));
  ck('바꾸기 — 여러 줄 렌더 글', sheet.replaceMarkers('A\n⟦시트:a⟧', () => 'h\n- x') === 'A\nh\n- x', '');
  ck('바꾸기 — 마커 없는 글·글자 아닌 값은 그대로', sheet.replaceMarkers('그냥 글', () => 'X') === '그냥 글' && sheet.replaceMarkers(null, () => 'X') === null, '');
  ck('바꾸기 — 규칙 밖 꼴(⟦시트: a⟧)은 안 건드린다', sheet.replaceMarkers('⟦시트: a⟧', () => 'X') === '⟦시트: a⟧', '');
  const stripped = sheet.stripSheetMarkers('A\n⟦시트:a⟧\nB ⟦시트:b⟧');
  ck('지우기 뒤엔 마커가 없다', stripped === 'A\nB' && !sheet.hasSheetMarker(stripped), J(stripped));

  // ── 렌더 ──
  const F = sheet.DEFAULT_SLOTS;
  ck('렌더 — 틀 순서, 빈 칸 생략', sheet.renderDelta({ 마음: '불안', 관계: '경계 → 연인', 몸: '' }, F)
    === '[지금 달라진 점 — 원본과 다르면 이쪽이 맞다]\n- 관계: 경계 → 연인\n- 마음: 불안', J(sheet.renderDelta({ 마음: '불안', 관계: '경계 → 연인', 몸: '' }, F)));
  ck('렌더 — 다 비면 빈 글', sheet.renderDelta({}, F) === '' && sheet.renderDelta(undefined, F) === '' && sheet.renderDelta({ 몸: '  ' }, F) === '', '');
  ck('렌더 — 틀 밖 칸은 안 나온다', sheet.renderDelta({ 기타: 'x' }, F) === '', '');
  ck('렌더 — 칸 안 줄바꿈은 한 줄로', sheet.renderDelta({ 몸: '왼팔 붕대\n회복 중' }, F).endsWith('- 몸: 왼팔 붕대 회복 중'), '');

  // ── CBS 다듬기 ──
  const N = { user: '노엘', char: '리비아' };
  const t1 = sheet.trimCbs('A{{#if a}}x{{#if b}}y{{/if}}z{{/if}}B', N);
  ck('CBS — 중첩 조건 블록은 통째로 빠진다', t1.text === 'AB' && t1.blocks === 1 && t1.unclosed === false, J(t1));
  const t2 = sheet.trimCbs('레벨: {{#if_pure {{equal::{{getvar::stats}}::1}}}}5{{/if}}끝', N);
  ck('CBS — 얼헌 꼴(여는 꼴 안의 중첩 매크로)', t2.text === '레벨: 끝' && t2.blocks === 1, J(t2));
  const t3 = sheet.trimCbs('앞{{#if x}}비밀', N);
  ck('CBS — 짝 없는 여는 꼴은 끝까지 빠지고 unclosed', t3.text === '앞' && t3.unclosed === true, J(t3));
  const t4 = sheet.trimCbs('{{User}}와 {{char}}, {{CHAR}}', N);
  ck('CBS — {{user}}·{{char}}는 대소문자 무관하게 이름으로', t4.text === '노엘와 리비아, 리비아', J(t4));
  ck('CBS — 나머지 매크로는 그대로', sheet.trimCbs('체력 {{getvar::hp}}', N).text === '체력 {{getvar::hp}}', '');
  ck('CBS — {{// 주석}}은 빠진다', sheet.trimCbs('a{{// 메모}}b', N).text === 'ab', '');
  ck('CBS — 이름이 없으면 {{user}}를 그대로 둔다', sheet.trimCbs('{{user}}', {}).text === '{{user}}', '');
  ck('CBS — 안 닫힌 {{는 글자로 둔다', sheet.trimCbs('a {{ b', N).text === 'a {{ b', '');
  ck('CBS — {{:else}} 갈래도 블록과 같이 빠진다', sheet.trimCbs('a{{#if x}}1{{:else}}2{{/if}}b', N).text === 'ab', '');

  // 실물 — 얼헌 로어북 123항목 (45개가 {{#if…}}를 쓴다, 2026-11-27 실측)
  let lore = [];
  try {
    const d = JSON.parse(fs.readFileSync(__P('../얼헌 개조용/얼헌 로어북.json'), 'utf8'));
    const a = Array.isArray(d) ? d : (d.data || d.entries || []);
    lore = Array.isArray(a) ? a : Object.values(a);
  } catch (e) { lore = []; }
  const left = lore.filter((e) => /\{\{#|\{\{\//.test(sheet.trimCbs(String(e?.content ?? ''), N).text));
  ck('실물 — 얼헌 로어북 123항목을 다듬으면 {{#·{{/가 하나도 안 남는다', lore.length === 123 && left.length === 0, `항목 ${lore.length} · 남음 ${left.length}`);

  // ── 설정 ──
  ck('설정 — 없거나 객체가 아니면 null', sheet.sheetsConfig({}) === null && sheet.sheetsConfig({ sheets: [] }) === null && sheet.sheetsConfig(null) === null, '');
  const c0 = sheet.sheetsConfig({ sheets: {} });
  ck('설정 — sheets: {} 기본값', c0 && c0.every === 0 && c0.minGap === 5 && c0.command === true && c0.moment === false && c0.notes === true && c0.guide === ''
    && J(c0.slots) === J(sheet.DEFAULT_SLOTS) && J(c0.items) === '{}', J(c0));
  ck('기본 틀 — 설계 §7 표 그대로', J(sheet.DEFAULT_SLOTS) === J([
    { id: '관계', desc: '주인공·주요 인물과의 사이', max: 200 },
    { id: '몸', desc: '다친 곳·몸과 겉모습에 남은 것', max: 150 },
    { id: '마음', desc: '지금의 감정·태도·결심', max: 200 },
    { id: '가진 것', desc: '얻거나 잃은 중요한 물건·능력·지위', max: 150 },
    { id: '알게 된 것', desc: '이야기 속에서 새로 알게 된 사실', max: 150 },
  ]), '');
  c0.slots[0].max = 1;
  ck('설정 — 기본 틀은 사본이다 (고쳐도 상수가 안 바뀐다)', sheet.DEFAULT_SLOTS[0].max === 200, '');
  const ITEM_SLOTS = [{ id: '능력', desc: '쓸 수 있는 힘', max: 100 }, { id: '평판', desc: '세상의 눈', max: 100 }];
  const c1 = sheet.sheetsConfig({ sheets: { items: [{ id: '리비아', slots: ITEM_SLOTS, keepOnRewind: true }], every: 20, minGap: 3, command: false, moment: true, notes: false, guide: '반말 금지' } });
  ck('설정 — 시트별 틀 덮어쓰기', J(sheet.frameFor(c1, '리비아')) === J(ITEM_SLOTS) && J(sheet.frameFor(c1, '노엘')) === J(sheet.DEFAULT_SLOTS), '');
  ck('설정 — keepOnRewind', sheet.keepOnRewind(c1, '리비아') === true && sheet.keepOnRewind(c1, '노엘') === false, '');
  ck('설정 — 시점 값', c1.every === 20 && c1.minGap === 3 && c1.command === false && c1.moment === true && c1.notes === false && c1.guide === '반말 금지', J(c1));
  ck('설정 — 기본 틀을 바꾸면 모든 시트가 그 틀', J(sheet.frameFor(sheet.sheetsConfig({ sheets: { slots: ITEM_SLOTS } }), '아무나')) === J(ITEM_SLOTS), '');

  // ── 검증 ──
  ck('검증 — sheets: {} 통과', errsOf({ sheets: {} }).length === 0, J(errsOf({ sheets: {} })));
  ck('검증 — sheets가 없으면 아무 말 없음', errsOf({}).length === 0, '');
  ck('검증 — 배열 sheets는 오류', errsOf({ sheets: [] }).length > 0, '');
  const slot = (id, max = 100) => ({ id, desc: 'd', max });
  ck('검증 — 칸 이름 중복', errsOf({ sheets: { slots: [slot('a'), slot('a')] } }).some((e) => e.includes('두 번')), J(errsOf({ sheets: { slots: [slot('a'), slot('a')] } })));
  ck('검증 — 칸 이름 13자', errsOf({ sheets: { slots: [slot('가'.repeat(13)), slot('b')] } }).length > 0, '');
  ck('검증 — 칸 이름 12자는 통과', errsOf({ sheets: { slots: [slot('가'.repeat(12)), slot('b')] } }).length === 0, '');
  ck('검증 — 칸 1개·9개', errsOf({ sheets: { slots: [slot('a')] } }).length > 0 && errsOf({ sheets: { slots: 'abcdefghi'.split('').map((x) => slot(x)) } }).length > 0, '');
  ck('검증 — max 39·301·빠짐', errsOf({ sheets: { slots: [slot('a', 39), slot('b')] } }).length > 0 && errsOf({ sheets: { slots: [slot('a', 301), slot('b')] } }).length > 0
    && errsOf({ sheets: { slots: [{ id: 'a', desc: 'd' }, slot('b')] } }).length > 0, '');
  ck('검증 — max 40·300 통과', errsOf({ sheets: { slots: [slot('a', 40), slot('b', 300)] } }).length === 0, '');
  ck('검증 — every 501·minGap 201', errsOf({ sheets: { every: 501 } }).length > 0 && errsOf({ sheets: { minGap: 201 } }).length > 0 && errsOf({ sheets: { every: 500, minGap: 200 } }).length === 0, '');
  ck('검증 — items 9개', errsOf({ sheets: { items: 'abcdefghi'.split('').map((id) => ({ id })) } }).length > 0 && errsOf({ sheets: { items: 'abcdefgh'.split('').map((id) => ({ id })) } }).length === 0, '');
  ck('검증 — 시트 이름 규칙', errsOf({ sheets: { items: [{ id: ' 리비아' }] } }).length > 0 && errsOf({ sheets: { items: [{ id: 'a:b' }] } }).length > 0
    && errsOf({ sheets: { items: [{ id: '가'.repeat(25) }] } }).length > 0 && errsOf({ sheets: { items: [{ id: '리비아' }, { id: '리비아' }] } }).length > 0, '');
  ck('검증 — 켜기 값은 true/false', errsOf({ sheets: { command: 'yes' } }).length > 0 && errsOf({ sheets: { notes: 1 } }).length > 0 && errsOf({ sheets: { guide: 3 } }).length > 0, '');
  ck('효과 — {sheet: true}·{sheet: [이름]} 통과', effErrs({ sheet: true }).length === 0 && effErrs({ sheet: ['리비아'] }).length === 0, '');
  ck('효과 — 글자·빈 배열·규칙 밖 이름·false는 오류', effErrs({ sheet: 'x' }).length > 0 && effErrs({ sheet: [] }).length > 0 && effErrs({ sheet: ['a:b'] }).length > 0 && effErrs({ sheet: false }).length > 0, '');
  ck('효과 — 다른 효과와 한 줄이면 오류', effErrs({ sheet: true, set: 'a' }).length > 0 && effErrs({ sheet: [], set: 'a' }).length >= 2, J(effErrs({ sheet: [], set: 'a' })));
  ck('효과 — 이름 9개는 오류', effErrs({ sheet: 'abcdefghi'.split('') }).length > 0, '');
}

let p = 0, f = 0;
for (const [ok, n, x] of R) { console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `→ ${x}`); ok ? p++ : f++; }
console.log(`\n${p} passed, ${f} failed`);
process.exit(f ? 1 : 0);
