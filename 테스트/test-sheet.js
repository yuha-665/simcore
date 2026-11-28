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
  // 최종 검토 중요 4 — 짝 없는 {{(오타)가 뒤의 글을 통째로 내보내 그 뒤 조건 블록이 보조에게 샜다
  const t5 = sheet.trimCbs('체력 {{getvar::hp} / {{#if {{getvar::s}}}}숨긴 비밀{{/if}} 끝', N);
  ck('★ CBS — 짝 없는 {{ 오타 뒤의 조건 블록도 빠진다 (오타는 글자로 남는다)', t5.text === '체력 {{getvar::hp} /  끝' && t5.blocks === 1 && t5.unclosed === false, J(t5));
  const t6 = sheet.trimCbs('A{{#if x}}{{오타 B{{/if}}C', N);
  ck('CBS — 블록 안의 짝 없는 {{도 블록과 같이 빠진다', t6.text === 'AC' && t6.unclosed === false, J(t6));

  // ── 원본 글 (사소 3 — 길이 상한, 마커 쪽을 남긴다) ──
  const okSrc = typeof sheet.sourceText === 'function';
  const longDesc = '세계관 앞글. '.repeat(1500) + '\n리비아는 상인이다. {{#if {{getvar::hard}}}}첩자다.{{/if}}\n⟦시트:리비아⟧\n' + '뒤 규칙. '.repeat(500);
  const s1 = okSrc ? sheet.sourceText(longDesc, '리비아', N, 600) : '';
  ck('★ 원본 상한 — 마커 앞(인물 부분)을 남기고 먼 앞글·마커 뒤 글은 자른다, 조건 블록은 자르기 전에 뺀다', okSrc && s1.length <= 602 && s1.includes('리비아는 상인이다.')
    && !s1.includes('첩자') && !s1.includes('뒤 규칙') && s1.startsWith('…') && !/⟦시트:/.test(s1), J(s1.slice(0, 60)));
  ck('원본 상한 — 짧은 원본은 마커만 떼고 그대로', okSrc && sheet.sourceText('세라는 견습 기사다.\n⟦시트:세라⟧', '세라', N) === '세라는 견습 기사다.', '');
  const s2 = okSrc ? sheet.sourceText('⟦시트:A⟧\n' + '가'.repeat(1000), 'A', N, 100) : '';
  ck('원본 상한 — 마커가 앞에 있으면 마커 뒤 글을 남긴다', okSrc && s2.startsWith('가') && s2.endsWith('…') && s2.length <= 101, J(s2.slice(-5)));
  ck('원본 — {{user}}·{{char}}는 이름으로', okSrc && sheet.sourceText('{{user}}의 친구\n⟦시트:A⟧', 'A', N) === '노엘의 친구', '');
  ck('LIMITS.sourceChars = 6000 (부분마다)', sheet.LIMITS.sourceChars === 6000, String(sheet.LIMITS.sourceChars));

  // ── 갱신 대화 (사소 4 — 이미지 태그는 뺀다) ──
  const cv = sheet.conversationText([{ role: 'char', data: '<img="세라 웃음">세라가 웃었다. <mimg="배경">' }], { charName: '세라' });
  ck('★ 갱신 대화 — 이미지 태그(<img>·<mimg>)는 보조에게 안 간다', cv === '세라: 세라가 웃었다.', J(cv));

  // ── 갱신 프롬프트 머리 (사소 9 — 주인공 이름을 모를 때) ──
  const pNoUser = sheet.buildUpdatePrompt({ cfg: sheet.sheetsConfig({ sheets: {} }), targets: [{ id: '세라', frame: sheet.DEFAULT_SLOTS, original: 'x', current: {}, notes: [] }], conversation: '유저: 안녕', names: { char: '변경 영지' } });
  ck('★ 주인공 이름을 모르면 "= 주인공" 대신 대화에서 찾으라고 쓴다', !pNoUser.includes('주인공(유저) = 주인공') && pNoUser.includes('주인공(유저)의 이름은 대화에서') && pNoUser.includes('이 봇 = 변경 영지'),
    pNoUser.split('\n').slice(0, 2).join(' | '));
  const pUser = sheet.buildUpdatePrompt({ cfg: sheet.sheetsConfig({ sheets: {} }), targets: [], conversation: '', names: { user: '레온', char: 'X' } });
  ck('주인공 이름을 알면 그 이름', pUser.includes('주인공(유저) = 레온'), '');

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
  // 최종 검토 중요 5 — 예약 이름(__proto__·constructor·prototype)은 마커도 이름도 아니다 (Object.prototype 오염)
  ck('★ 예약 이름은 마커가 아니다 — 찾기·바꾸기·지우기 모두', J(sheet.findMarkers('⟦시트:__proto__⟧ ⟦시트:constructor⟧ ⟦시트:prototype⟧')) === '[]'
    && sheet.replaceMarkers('⟦시트:__proto__⟧', () => 'X') === '⟦시트:__proto__⟧' && !sheet.hasSheetMarker('⟦시트:constructor⟧'), '');
  ck('예약 이름을 품은 긴 이름은 된다 (__proto__x)', J(sheet.findMarkers('⟦시트:__proto__x⟧')) === J(['__proto__x']), '');
  ck('★ 예약 이름은 시트·칸·효과 이름 검증에서 오류', errsOf({ sheets: { items: [{ id: '__proto__' }] } }).length > 0 && errsOf({ sheets: { items: [{ id: 'constructor' }] } }).length > 0
    && errsOf({ sheets: { slots: [slot('__proto__'), slot('b')] } }).length > 0 && effErrs({ sheet: ['prototype'] }).length > 0, '');
}

// ═══════════════ ② 상태·효과·시점 판정 (작업 2) ═══════════════
// 묶음마다 guard — 아직 없는 함수를 부르다 던지면 그 묶음 하나가 FAIL로 남고 나머지는 돈다
const guard = (label, fn) => { try { fn(); } catch (e) { ck(`${label} — 예외 없이 돈다`, false, e.message); } };
const engine = SC.require('engine');
const V = SC.require('validate');
const { TEMPLATES } = SC.require('templates');
const rng = () => 0.42;
const cp = (o) => JSON.parse(JSON.stringify(o));
const cycle = (schema, state, o = {}) => {
  const sp = engine.sendPhase(schema, state, { rng, seenSheets: o.seen ?? null });
  const op = engine.outputPhase(schema, sp.state, o.changes ?? {}, {}, { rng, sheetNotes: o.notes ?? null, sheetMoment: o.moment === true });
  return { send: sp.state, out: op.state, prompt: sp.promptBlock };
};
const S = { simcore: '0.1', meta: { name: '시트' }, vars: [{ id: 'x', label: 'x', type: 'int', init: 1, min: 0, max: 9 }], sheets: { every: 20 } };
const S0 = { ...cp(S), sheets: {} };
guard('② 옵트인', () => {
  // 옵트인 — 내장 템플릿 16종
  const tpls = Object.entries(TEMPLATES).map(([k, t]) => [k, cp(t.schema ?? t)]);
  const leaks = [];
  for (const [k, s] of tpls) {
    try {
      const r = cycle(s, engine.initState(s, { rng }));
      if ([r.send, r.out].some((x) => x.sheets !== undefined || x.meta.sheetQueue !== undefined || x.meta.sheetDue !== undefined)) leaks.push(k);
    } catch (e) { leaks.push(`${k}(${e.message})`); }
  }
  ck('옵트인 — 내장 템플릿 16종 한 바퀴에 state.sheets·meta.sheetQueue·meta.sheetDue가 없다', tpls.length === 16 && leaks.length === 0, `${tpls.length}종 · ${leaks.join(', ')}`);
});
guard('② 붙이기·every', () => {
  // 붙이기 — 턴 100에 처음 켠 채팅 + every 20 (검토 초점 4)
  const st100 = engine.reconcileState(cp(S), { vars: { x: 1 }, meta: { turn: 100 } });
  ck('붙이기 — 처음 붙을 때 lastTurn = 그 턴, cut -1, 칸 없음', st100.sheets && st100.sheets.lastTurn === 100 && st100.sheets.cut === -1 && J(st100.sheets.slots) === '{}'
    && J(st100.sheets.notes) === '[]', J(st100.sheets));
  ck('붙이기 — 이미 있으면 안 건드린다', (() => { const st = cp(st100); st.sheets.lastTurn = 7; return engine.reconcileState(cp(S), st).sheets.lastTurn === 7; })(), '');
  const dueAt = [];
  for (let T = 101; T <= 121; T++) {
    const st = cp(st100); st.meta.turn = T;
    sheet.noteSeen(st, ['리비아'], T);
    if (sheet.resolveDue(cp(S), st)) dueAt.push(T);
  }
  ck('every 20 — 켠 직후엔 안 돌고 120턴부터 (lastTurn이 그대로면 계속 due)', J(dueAt) === J([120, 121]), J(dueAt));
  let s2 = cp(st100); let firstDue = null;
  for (let i = 0; i < 25 && !firstDue; i++) {
    const T = s2.meta.turn;
    const r = cycle(cp(S), s2, { seen: ['리비아'] });
    if (r.out.meta.sheetDue) firstDue = { T, due: r.out.meta.sheetDue };
    s2 = r.out;
  }
  ck('엔진 배선 — 응답 단계가 120턴에 자동 due (why = 20턴마다)', firstDue && firstDue.T === 120 && firstDue.due.turn === 120 && firstDue.due.explicit === false
    && J(firstDue.due.ids) === J(['리비아']) && J(firstDue.due.why) === J(['20턴마다']), J(firstDue));
});
guard('② every — 갱신이 실패한 뒤 (최종 검토 중요 1)', () => {
  // 갱신이 실패하면 applyUpdate가 안 돈다 — 어댑터는 due만 지운다. 그래도 다음 시도는 every 뒤 (매 턴 다시 돌지 않는다)
  const SF = cp(S); SF.sheets = { every: 2, minGap: 0 };
  let st = engine.reconcileState(cp(SF), { vars: { x: 1 }, meta: { turn: 0 } });
  const dues = [];
  for (let i = 0; i < 8; i++) {
    const T = st.meta.turn;
    const r = cycle(SF, st, { seen: ['리비아'] });
    if (r.out.meta.sheetDue) dues.push(T);
    st = r.out;
    delete st.meta.sheetDue;
  }
  ck('★ every 2 + 갱신이 매번 실패 — 2턴마다 한 번씩만 (시도가 간격을 쓴다)', J(dues) === J([2, 4, 6]), J(dues));
  const ex = engine.reconcileState(cp(SF), { vars: { x: 1 }, meta: { turn: 10 } });
  ex.meta.turn = 15;
  ex.meta.sheetQueue = [{ ids: ['리비아'], why: '명령' }];
  sheet.resolveDue(SF, ex);
  ck('명령으로 시도한 턴도 lastTurn — 간격은 그 시도에서 다시 센다', ex.sheets.lastTurn === 15, J(ex.sheets));
});
guard('② 효과', () => {
  // 효과 — 이벤트(응답 단계)·액션(전송 단계)
  const SE = cp(S); SE.sheets = {};
  SE.rules = { onTurn: [], events: [{ id: 'arc', when: 'x == 2', effects: [{ sheet: true }], once: true }] };
  SE.actions = [{ id: 'note', label: '시트 정리', mode: 'oneshot', effects: [{ sheet: ['노엘'] }] }];
  const base = engine.initState(SE, { rng }); base.vars.x = 2;
  const ev = cycle(SE, base, { seen: ['리비아'] });
  ck('효과 — 이벤트의 {sheet: true} → 그 턴 응답 뒤 explicit due (본 시트)', ev.out.meta.sheetDue && ev.out.meta.sheetDue.explicit === true && J(ev.out.meta.sheetDue.ids) === J(['리비아']), J(ev.out.meta.sheetDue));
  ck('효과 — 판정 뒤 큐는 비어 있다', !(ev.out.meta.sheetQueue && ev.out.meta.sheetQueue.length), J(ev.out.meta.sheetQueue));
  const armed = engine.toggleAction(SE, engine.initState(SE, { rng }), 'note');
  const ac = cycle(SE, armed.state, { seen: [] });
  ck('효과 — 액션(전송 단계)의 {sheet: [노엘]} → 그 턴 응답 뒤, 안 본 시트도 이름이 있으면 대상', armed.armed === true && ac.out.meta.sheetDue && J(ac.out.meta.sheetDue.ids) === J(['노엘'])
    && ac.out.meta.sheetDue.explicit === true, J({ armed: armed.armed, blocked: armed.blocked, due: ac.out.meta.sheetDue }));
  ck('효과 — sheets 절이 없는 봇에선 큐가 안 생긴다', (() => { const s = cp(SE); delete s.sheets; const st = engine.initState(s, { rng }); st.vars.x = 2; const r = cycle(s, st); return r.out.meta.sheetQueue === undefined && r.out.meta.sheetDue === undefined; })(), '');
});
guard('② minGap·일단락', () => {
  // minGap + 일단락
  const SM = cp(S); SM.sheets = { moment: true, minGap: 5 };
  const sm = engine.reconcileState(cp(SM), { vars: { x: 1 }, meta: { turn: 10 } });
  const momentAt = (T, moment = true) => { const st = cp(sm); st.meta.turn = T; sheet.noteSeen(st, ['리비아'], T); return sheet.resolveDue(SM, st, { moment }); };
  ck('minGap 5 + 일단락 — 4턴 뒤엔 없음, 5턴 뒤 due (why = 일단락)', momentAt(14) === null && momentAt(15) && J(momentAt(15).why) === J(['일단락']) && momentAt(15).explicit === false, J(momentAt(15)));
  ck('일단락 신호가 없으면 안 돈다', momentAt(30, false) === null, '');
  ck('moment를 끈 봇은 신호가 와도 안 돈다', (() => { const s = { ...cp(S), sheets: {} }; const st = engine.reconcileState(cp(s), { vars: { x: 1 }, meta: { turn: 10 } }); st.meta.turn = 15; sheet.noteSeen(st, ['리비아'], 15); return sheet.resolveDue(s, st, { moment: true }) === null; })(), '');
});
guard('② 대상', () => {
  // 대상 — 지난 갱신 뒤 본 시트만, 명시 이름은 안 봤어도
  const tg = engine.reconcileState(cp(S0), { vars: { x: 1 }, meta: { turn: 12 } });
  tg.sheets.last = { A: { turn: 10, outIndex: 5, why: '' } };
  tg.sheets.seen = { A: 10, B: 11 };
  tg.meta.sheetQueue = [{ ids: null, why: '명령' }, { ids: ['C'], why: '효과' }];
  const dt = sheet.resolveDue(S0, tg);
  ck('대상 — 지난 갱신 뒤 본 시트(B) + 명시 이름(C), 갱신 뒤 안 본 A는 빠진다', dt && J(dt.ids.slice().sort()) === J(['B', 'C']) && dt.explicit === true
    && J(dt.why) === J(['명령', '효과']) && J(tg.meta.sheetQueue ?? []) === '[]' && J(tg.meta.sheetDue) === J(dt), J({ dt, q: tg.meta.sheetQueue }));
  ck('대상이 비면 null — 본 시트도 이름도 없는 명령', (() => { const st = engine.reconcileState(cp(S0), { vars: { x: 1 }, meta: { turn: 3 } }); st.meta.sheetQueue = [{ ids: null, why: '명령' }]; const r = sheet.resolveDue(S0, st); return r === null && !st.meta.sheetDue && !(st.meta.sheetQueue || []).length; })(), '');
  ck('되감은 턴은 판정 없이 깃발만 지운다', (() => { const st = engine.reconcileState(cp(S0), { vars: { x: 1 }, meta: { turn: 3 } }); st.meta.sheetQueue = [{ ids: ['A'], why: '효과' }]; st.meta.sheetRewound = true; st.meta.sheetDue = { ids: ['A'] }; const r = sheet.resolveDue(S0, st); return r === null && !st.meta.sheetRewound && !(st.meta.sheetQueue || []).length && !st.meta.sheetDue; })(), '');
});
guard('② 메모', () => {
  // 메모
  const nt = engine.reconcileState(cp(S0), { vars: { x: 1 }, meta: { turn: 5 } });
  sheet.addNotes(nt, { A: '가'.repeat(70), B: '허용 밖', C: 3 }, 5, ['A', 'C']);
  ck('메모 — 60자 자르기, 허용 밖 이름·글자 아닌 값은 버린다', nt.sheets.notes.length === 1 && nt.sheets.notes[0].text === '가'.repeat(60) && nt.sheets.notes[0].id === 'A' && nt.sheets.notes[0].turn === 5, J(nt.sheets.notes));
  for (let i = 0; i < 25; i++) sheet.addNotes(nt, { A: `일${i}` }, 6 + i, ['A']);
  ck('메모 — 20줄 상한, 오래된 것부터 빠진다', nt.sheets.notes.length === 20 && nt.sheets.notes[0].text === '일5' && nt.sheets.notes[19].text === '일24', J(nt.sheets.notes.map((n) => n.text)));
  ck('메모 — 빈 글·공백은 버린다', (() => { const st = engine.reconcileState(cp(S0), { vars: { x: 1 }, meta: { turn: 1 } }); sheet.addNotes(st, { A: '   ' }, 1, ['A']); return st.sheets.notes.length === 0; })(), '');
  const nw = cycle(cp(S0), engine.initState(cp(S0), { rng }), { seen: ['A'], notes: { A: '다쳤다', B: '안 나옴' } });
  ck('엔진 배선 — 본 시트가 send 상태에, 응답 단계 메모는 이번 턴에 본 시트만', nw.send.sheets.seen.A === nw.send.meta.turn && nw.out.sheets.notes.length === 1 && nw.out.sheets.notes[0].id === 'A', J(nw.out.sheets));
});
guard('② 예약 이름·물려받은 이름 (최종 검토 중요 5)', () => {
  const fresh = () => engine.reconcileState(cp(S0), { vars: { x: 1 }, meta: { turn: 1 } });
  let polluted = null;
  try {
    const st = fresh();
    sheet.setSlot(st, '__proto__', '관계', '오염', sheet.DEFAULT_SLOTS);
    const r = sheet.sanitizeUpdate(JSON.parse('{"sheets":{"__proto__":{"관계":"오염"}}}'), [{ id: '__proto__', frame: sheet.DEFAULT_SLOTS }]);
    sheet.applyUpdate(st, ['__proto__'], JSON.parse('{"__proto__":{"관계":"오염"}}'), { turn: 1 });
    sheet.setSlot(st, '리비아', '__proto__', '오염', [{ id: '__proto__', desc: '', max: 50 }]);
    polluted = ({}).관계 !== undefined || Object.getPrototypeOf(st.sheets.slots) !== Object.prototype || Object.keys(r.updates).length > 0;
  } finally { delete Object.prototype.관계; }
  ck('★ __proto__ 이름이 setSlot·sanitizeUpdate·applyUpdate에 와도 Object.prototype이 그대로', polluted === false, String(polluted));
  // toString·constructor 같은 물려받은 이름 — 바로 읽으면 함수가 나와 갱신이 조용히 사라졌다
  let ok = false;
  try {
    const r = sheet.sanitizeUpdate(JSON.parse('{"sheets":{"toString":{"관계":"친해짐"}}}'), [{ id: 'toString', frame: sheet.DEFAULT_SLOTS }]);
    const st = fresh();
    sheet.applyUpdate(st, ['toString'], r.updates, { turn: 1 });
    ok = Object.prototype.hasOwnProperty.call(st.sheets.slots, 'toString') && st.sheets.slots.toString.관계 === '친해짐' && Object.prototype.toString.관계 === undefined;
  } finally { delete Object.prototype.toString.관계; }
  ck('★ 이름이 toString인 시트도 정제·적용된다 (물려받은 함수에 쓰지 않는다)', ok, '');
});
guard('② 검증', () => {
  // 검증
  // (변수 0개 + sheets만 = activeSections '시트'는 작업 9 — FEATURE_MAP·탭과 같이 들어가야 test-featuremap 교차 검사가 맞는다)
  const NV = { simcore: '0.1', meta: { name: 'n' }, vars: [{ id: 'x', label: 'x', type: 'int', init: 1 }], sheets: {} };
  const vr = V.validateSchema(cp(NV));
  ck('검증 — sheets: {} 절이 validateSchema를 통과', vr.ok, J(vr.errors));
  ck('검증 — sheets가 알려진 최상위 키 (경고 없음)', !vr.warnings.some((w) => /sheets/.test(`${w.path} ${w.msg}`)), J(vr.warnings));
  const EV = cp(NV); EV.rules = { onTurn: [], events: [{ id: 'e', when: 'true', effects: [{ sheet: ['리비아'] }] }] };
  ck('검증 — 이벤트 효과 {sheet: [리비아]} 통과', V.validateSchema(cp(EV)).ok, J(V.validateSchema(cp(EV)).errors));
  const EB = cp(EV); EB.rules.events[0].effects = [{ sheet: 'x' }];
  ck('검증 — 잘못된 sheet 효과는 오류', !V.validateSchema(cp(EB)).ok, '');
  const EN = cp(EV); delete EN.sheets;
  ck('검증 — sheets 절 없이 sheet 효과를 쓰면 오류', V.validateSchema(cp(EN)).errors.some((e) => /sheets/.test(e.msg)), J(V.validateSchema(cp(EN)).errors));
  ck('검증 — 잘못된 sheets 절은 validateSchema 오류로', !V.validateSchema({ ...cp(NV), sheets: { every: -1 } }).ok, '');
  const OT = cp(NV); OT.vars = [{ id: 'x', label: 'x', type: 'int', init: 1 }]; OT.rules = { onTurn: [{ sheet: true }], events: [] };
  ck('검증 — onTurn에 sheet 효과는 오류 (매 턴 갱신 = 널뛰기)', V.validateSchema(cp(OT)).errors.some((e) => e.path === '$.rules.onTurn[0]' && /매 턴/.test(e.msg)), J(V.validateSchema(cp(OT)).errors));
});

// ═══════════════ ③ 보조 얹힘·/시트·세션 (작업 3) ═══════════════
const NVx = { simcore: '0.1', meta: { name: 'n' }, vars: [] };
const seenNow = (schema, ids) => engine.sendPhase(schema, engine.initState(schema, { rng }), { rng, seenSheets: ids }).state;
guard('③ 보조 프롬프트', () => {
  const hit = [];
  for (const [k, t] of Object.entries(TEMPLATES)) {
    const s = cp(t.schema ?? t);
    const st = engine.sendPhase(s, engine.initState(s, { rng }), { rng }).state;
    if (/sheet_/.test(engine.buildAuxPrompt(s, st, '서사', '유저 글', ''))) hit.push(k);
  }
  ck('옵트인 — 시트 없는 템플릿 16종의 보조 프롬프트에 sheet_가 없다', hit.length === 0, hit.join(', '));
  const SA = { ...cp(S0), sheets: { moment: true } };
  const pSeen = engine.buildAuxPrompt(SA, seenNow(SA, ['리비아']), '서사', '글', '');
  ck('시트 켠 봇 — 이번 턴에 본 시트가 있으면 sheet_notes 줄과 그 이름', pSeen.includes('"sheet_notes"') && pSeen.includes('리비아'), '');
  ck('일단락을 켠 봇 — sheet_moment 줄', pSeen.includes('"sheet_moment"'), '');
  ck('이번 턴에 본 시트가 없으면 시트 줄이 없다', !/sheet_/.test(engine.buildAuxPrompt(SA, seenNow(SA, []), '서사', '글', '')), '');
  const SN = { ...cp(S0), sheets: { notes: false } };
  ck('notes·moment가 다 꺼지면 시트 줄이 없다', !/sheet_/.test(engine.buildAuxPrompt(SN, seenNow(SN, ['리비아']), '서사', '글', '')), '');
  const SO = { ...cp(S0), sheets: {} };
  const pNotes = engine.buildAuxPrompt(SO, seenNow(SO, ['리비아']), '서사', '글', '');
  ck('notes만 켜면 sheet_notes만', pNotes.includes('"sheet_notes"') && !pNotes.includes('"sheet_moment"'), '');
  ck('auxAsk — 이번 턴에 본 시트와 켜진 것', J(sheet.auxAsk(SA, seenNow(SA, ['리비아']))) === J({ ids: ['리비아'], notes: true, moment: true }) && sheet.auxAsk(SA, seenNow(SA, [])) === null,
    J(sheet.auxAsk(SA, seenNow(SA, ['리비아']))));
  ck('auxBudget — 본 시트 수 × 45 + 일단락 15', sheet.auxBudget(SA, seenNow(SA, ['리비아', '노엘'])) === 105 && sheet.auxBudget(SO, seenNow(SO, ['리비아'])) === 45 && sheet.auxBudget(SO, seenNow(SO, [])) === 0, '');
  const b0 = engine.auxOutputBudget(SA, seenNow(SA, []), '서사'), b2 = engine.auxOutputBudget(SA, seenNow(SA, ['리비아', '노엘']), '서사');
  ck('auxOutputBudget이 본 시트만큼 는다', b2 > b0, `${b0} → ${b2}`);
  ck('auxHasWork — 일단락을 켰을 때만 참 (메모만으론 보조를 안 부른다)', engine.auxHasWork({ ...cp(NVx), sheets: { moment: true } }) === true && engine.auxHasWork({ ...cp(NVx), sheets: {} }) === false, '');
  const SMm = { ...cp(NVx), sheets: { moment: true } };
  ck('★ 일단락은 시트가 실린 턴에만 보조를 부른다 (사소 12 — 상태를 모르면 있다고 본다)', engine.auxHasWork(SMm, seenNow(SMm, [])) === false && engine.auxHasWork(SMm, seenNow(SMm, ['리비아'])) === true && engine.auxHasWork(SMm) === true,
    J([engine.auxHasWork(SMm, seenNow(SMm, [])), engine.auxHasWork(SMm, seenNow(SMm, ['리비아']))]));
});
guard('③ 보조 응답', () => {
  const pr = (t) => engine.parseAuxResponse(t);
  const a = pr('{"changes":{},"reasons":{},"sheet_notes":{"리비아":"왼팔을 다쳤다"},"sheet_moment":true}');
  ck('파싱 — sheet_notes·sheet_moment', a && J(a.sheetNotes) === J({ 리비아: '왼팔을 다쳤다' }) && a.sheetMoment === true, J(a));
  ck('파싱 — sheet_moment는 true·"true"·1을 참으로', pr('{"changes":{},"sheet_moment":"true"}').sheetMoment === true && pr('{"changes":{},"sheet_moment":1}').sheetMoment === true
    && pr('{"changes":{},"sheet_moment":"no"}').sheetMoment === false, '');
  const only = pr('{"sheet_notes":{"리비아":"x"}}');
  ck('파싱 — 시트 키만 든 응답도 형식 위반으로 안 버린다', !!only && J(only.sheetNotes) === J({ 리비아: 'x' }), J(only));
  ck('파싱 — 없으면 null·false', pr('{"changes":{}}').sheetNotes === null && pr('{"changes":{}}').sheetMoment === false, '');
  ck('파싱 — 배열·글자 sheet_notes는 null', pr('{"changes":{},"sheet_notes":["x"]}').sheetNotes === null && pr('{"changes":{},"sheet_notes":"x"}').sheetNotes === null, '');
  const nested = pr('{"changes":{"sheet_notes":{"리비아":"x"},"sheet_moment":true},"reasons":{}}');
  ck('파싱 — changes 안에 넣어 온 시트 키도 끌어올리고 changes에선 뺀다', J(nested.sheetNotes) === J({ 리비아: 'x' }) && nested.sheetMoment === true
    && !('sheet_notes' in nested.changes) && !('sheet_moment' in nested.changes), J(nested));
});
guard('③ /시트', () => {
  const st = engine.initState(S0, { rng });
  const r1 = engine.applyChatCommands(S0, st, '말을 건다\n/시트');
  ck('/시트 → sheetAsk(이번에 본 시트 전부 = null), 줄은 시스템 안내로', r1.sheetAsk && r1.sheetAsk.ids === null && r1.text === '말을 건다\n(시스템: 시트 갱신 — 이번 응답 뒤)'
    && r1.applied.some((x) => x.id === 'sheet'), J(r1));
  const r2 = engine.applyChatCommands(S0, st, '/시트 리비아');
  ck('/시트 리비아 → 그 이름만', r2.sheetAsk && J(r2.sheetAsk.ids) === J(['리비아']), J(r2.sheetAsk));
  const r3 = engine.applyChatCommands({ ...cp(S0), sheets: { command: false } }, st, '/시트');
  ck('command: false면 글 그대로', r3.text === '/시트' && !r3.sheetAsk, J(r3));
  const r4 = engine.applyChatCommands(S0, st, '/시트 a:b');
  ck('이름 규칙 위반은 사용법 줄, 요청 없음', !r4.sheetAsk && /^\(시스템: 시트/.test(r4.text) && !r4.applied.length, J(r4));
  const r6 = engine.applyChatCommands(S0, st, '/시트- 리비아');
  ck('빼기 꼴(/시트-)은 사용법 줄, 요청 없음', !r6.sheetAsk && /^\(시스템: 시트/.test(r6.text), J(r6));
  const r7 = engine.applyChatCommands(S0, st, '/시트 리비아\n/시트 노엘');
  ck('한 글에 둘이면 이름을 모은다', r7.sheetAsk && J(r7.sheetAsk.ids) === J(['리비아', '노엘']), J(r7.sheetAsk));
  const NS = cp(S); delete NS.sheets;
  const r5 = engine.applyChatCommands(NS, engine.initState(NS, { rng }), '/시트');
  ck('시트 없는 봇 — /시트는 글 그대로', r5.text === '/시트' && !r5.sheetAsk, J(r5));
});
const asyncTests = [];
asyncTests.push(['③ 세션', async () => {
  const { SimSession } = SC.require('session');
  const { MapBackend } = SC.require('store');
  const s = new SimSession(cp(S0), new MapBackend(), { chatId: 'c1' });
  await s.init(-1);
  await s.onSend(0, '안녕', { seenSheets: ['리비아'] });
  const send0 = await s.store.load('send', 0);
  ck('세션 — onSend의 seenSheets가 send:0에', !!send0 && !!send0.sheets && send0.sheets.seen['리비아'] === send0.meta.turn, J(send0 && send0.sheets));
  const aux = '{"changes":{},"reasons":{},"sheet_notes":{"리비아":"왼팔을 다쳤다"}}';
  await s.onOutput(1, aux);
  const out1 = await s.store.load('out', 1);
  ck('세션 — 보조 메모가 out:1에', out1.sheets.notes.length === 1 && out1.sheets.notes[0].text === '왼팔을 다쳤다', J(out1.sheets));
  await s.onOutput(1, aux);
  const out1b = await s.store.load('out', 1);
  ck('세션 — 같은 자리 리롤은 메모를 두 번 안 쌓는다', out1b.sheets.notes.length === 1, J(out1b.sheets.notes));
}]);

// ═══════════════ ④ 갱신 호출의 순수 로직 (작업 4) ═══════════════
guard('④ 프롬프트', () => {
  const cfg = sheet.sheetsConfig({ sheets: { guide: '반말로 쓰지 마라' } });
  const frame = sheet.frameFor(cfg, '리비아');
  const p = sheet.buildUpdatePrompt({ cfg, names: { user: '노엘', char: '리비아' }, conversation: '유저: 안녕\n\n리비아: 왔어?',
    targets: [{ id: '리비아', frame, original: '리비아는 경계심이 많다.', current: { 관계: '경계 → 호기심' }, notes: [{ turn: 3, id: '리비아', text: '손을 잡았다' }] }] });
  const at = (s) => p.indexOf(s);
  const G = sheet.DEFAULT_GUIDE.split('\n');
  ck('기본 지침 일곱 줄(설계 §11, 작업 4 6단계 시험으로 다듬은 판)이 그대로', G.length === 7 && G.every((l) => p.includes(l)) && G[0].includes("'지금 달라진 점' 칸만") && G[1].includes('지어내지 않는다')
    && G[4].includes('""로 비운다') && G[6].includes('아직 드러나지 않은 것'), J(G));
  ck('순서 — 지침 → 봇 지침 → 원본 → 지금 칸 → 틀 → 메모 → 대화 → 계약', at(G[0]) >= 0 && at(G[0]) < at('반말로 쓰지 마라') && at('반말로 쓰지 마라') < at('리비아는 경계심이 많다.')
    && at('리비아는 경계심이 많다.') < at('경계 → 호기심') && at('경계 → 호기심') < at('다친 곳·몸과 겉모습에 남은 것') && at('다친 곳·몸과 겉모습에 남은 것') < at('손을 잡았다')
    && at('손을 잡았다') < at('왔어?') && at('왔어?') < at('"sheets"'), p);
  ck('틀에 칸 이름·설명·상한', p.includes('관계') && p.includes('주인공·주요 인물과의 사이') && p.includes('200자'), '');
  ck('출력 계약 — 뺀 칸 그대로·"" 비움·변화 없음 {"sheets": {}}', p.includes('{"sheets": {}}') && p.includes('""'), '');
  ck('주인공·이 봇 이름을 알려 준다', p.includes('노엘') && p.includes('리비아'), '');
  const frame0 = sheet.DEFAULT_SLOTS;
  const p0 = sheet.buildUpdatePrompt({ cfg: sheet.sheetsConfig({ sheets: {} }), names: {}, conversation: 'x', targets: [{ id: 'a', frame: frame0, original: 'o', current: {}, notes: [] }] });
  ck('봇 지침·메모가 비면 그 절이 없고, 빈 칸은 (아직 없음)', !p0.includes('반말') && !p0.includes('메모') && p0.includes('(아직 없음)'), p0);
  ck('예산 — 칸 상한 합 / 1.6 + 120 (기본 틀 1장 = 652, 2장 = 1183)', sheet.updateBudget(cfg, [{ id: '리비아', frame }]) === 652 && sheet.updateBudget(cfg, [{ id: 'a', frame }, { id: 'b', frame }]) === 1183,
    String(sheet.updateBudget(cfg, [{ id: '리비아', frame }])));
});
guard('④ 정제', () => {
  const targets = [{ id: '리비아', frame: sheet.DEFAULT_SLOTS }];
  const r = sheet.sanitizeUpdate({ sheets: { 리비아: { 관계: '연인', 기타: 'x', 몸: 3, 마음: '가'.repeat(201) }, 노엘: { 관계: 'x' } } }, targets);
  ck('정제 — 대상 밖 시트·틀 밖 칸·글자 아닌 값은 dropped', J(r.dropped.slice().sort()) === J(['노엘', '리비아.기타', '리비아.몸'].sort()), J(r));
  ck('정제 — 상한 초과는 잘라 넣고 trimmed', r.updates.리비아.마음 === '가'.repeat(200) && J(r.trimmed) === J(['리비아.마음']) && r.updates.리비아.관계 === '연인', J(r.updates));
  ck('정제 — 빈 글은 비움으로 남는다', sheet.sanitizeUpdate({ sheets: { 리비아: { 몸: '' } } }, targets).updates.리비아.몸 === '', '');
  ck('정제 — sheets가 없거나 객체가 아니면 빈 결과', J(sheet.sanitizeUpdate({}, targets).updates) === '{}' && J(sheet.sanitizeUpdate(null, targets).updates) === '{}'
    && J(sheet.sanitizeUpdate({ sheets: [] }, targets).updates) === '{}', '');
  ck('정제 — 칸 안 줄바꿈은 한 줄로', sheet.sanitizeUpdate({ sheets: { 리비아: { 몸: '붕대\n회복 중' } } }, targets).updates.리비아.몸 === '붕대 회복 중', '');
});
guard('④ 적용·되돌리기', () => {
  const st = engine.reconcileState(cp(S0), { vars: { x: 1 }, meta: { turn: 9 } });
  st.sheets.slots = { 리비아: { 관계: '경계', 몸: '멀쩡' } };
  st.sheets.notes = [{ turn: 7, id: '리비아', text: 'a' }, { turn: 8, id: '노엘', text: 'b' }, { turn: 8, id: '다른', text: 'c' }];
  const ch = sheet.applyUpdate(st, ['리비아', '노엘'], { 리비아: { 관계: '연인', 몸: '', 마음: '설렘' } }, { turn: 8, outIndex: 17, why: '명령' });
  ck('적용 — 바뀐 칸·지운 칸·새 칸', J(st.sheets.slots.리비아) === J({ 관계: '연인', 마음: '설렘' }), J(st.sheets.slots));
  ck('적용 — prev는 바뀐 칸의 옛 값만(비어 있던 칸 = null)', J(st.sheets.prev.리비아) === J({ 관계: '경계', 몸: '멀쩡', 마음: null }), J(st.sheets.prev));
  ck('적용 — 바뀐 게 없는 시트(노엘)는 prev를 안 건드린다', st.sheets.prev.노엘 === undefined, J(st.sheets.prev));
  ck('적용 — last는 대상 전부, lastTurn, 대상 시트의 메모만 소비', st.sheets.last.리비아.turn === 8 && st.sheets.last.리비아.outIndex === 17 && st.sheets.last.노엘.why === '명령'
    && st.sheets.lastTurn === 8 && J(st.sheets.notes) === J([{ turn: 8, id: '다른', text: 'c' }]), J(st.sheets));
  ck('적용 — changed 목록', J(ch.map((c) => `${c.id}.${c.slot}:${c.from}→${c.to}`).sort()) === J(['리비아.관계:경계→연인', '리비아.마음:→설렘', '리비아.몸:멀쩡→'].sort()), J(ch));
  ck('되돌리기 — 한 단계', sheet.undoLast(st, '리비아') === true && J(st.sheets.slots.리비아) === J({ 관계: '경계', 몸: '멀쩡' }) && st.sheets.prev.리비아 === undefined, J(st.sheets));
  ck('되돌리기 — prev가 없으면 false', sheet.undoLast(st, '리비아') === false, '');
  ck('손 고치기 — 상한·빈 글 = 지움·틀 밖 거부', sheet.setSlot(st, '리비아', '몸', '가'.repeat(160), sheet.DEFAULT_SLOTS) === true && st.sheets.slots.리비아.몸 === '가'.repeat(150)
    && sheet.setSlot(st, '리비아', '몸', '', sheet.DEFAULT_SLOTS) === true && st.sheets.slots.리비아.몸 === undefined
    && sheet.setSlot(st, '리비아', '기타', 'x', sheet.DEFAULT_SLOTS) === false, J(st.sheets.slots));
  ck('손 고치기 — 새 시트 칸도 쓸 수 있다', sheet.setSlot(st, '새인물', '관계', '친구', sheet.DEFAULT_SLOTS) === true && st.sheets.slots.새인물.관계 === '친구', J(st.sheets.slots));
  ck('빈 결과 {"sheets": {}}는 칸을 안 바꾼다', (() => {
    const s2 = engine.reconcileState(cp(S0), { vars: { x: 1 }, meta: { turn: 3 } }); s2.sheets.slots = { a: { 관계: 'x' } };
    sheet.applyUpdate(s2, ['a'], sheet.sanitizeUpdate({ sheets: {} }, [{ id: 'a', frame: sheet.DEFAULT_SLOTS }]).updates, { turn: 2, outIndex: 5, why: 'w' });
    return J(s2.sheets.slots) === J({ a: { 관계: 'x' } }) && s2.sheets.prev.a === undefined && s2.sheets.last.a.turn === 2;
  })(), '');
});
guard('④ 대화 글·크기', () => {
  const msgs = [
    { role: 'char', data: '첫 인사 ⟦simcore:0⟧' },
    { role: 'user', data: '안녕' },
    { role: 'char', data: '왔어? ⟦시트:리비아⟧' },
    { role: 'user', data: '응' },
    { role: 'char', data: '가'.repeat(50) },
  ];
  const t1 = sheet.conversationText(msgs, { fromIndex: 1, toIndex: 3, maxChars: 1000, charName: '리비아' });
  ck('대화 — 범위·머리·마커 뗌·시간순', t1 === '유저: 안녕\n\n리비아: 왔어?\n\n유저: 응', J(t1));
  const t2 = sheet.conversationText(msgs, { fromIndex: 0, toIndex: 4, maxChars: 60, charName: '리비아' });
  ck('대화 — 최신부터 상한까지 (넘치는 옛 메시지는 빠진다)', t2.endsWith('가'.repeat(50)) && !t2.includes('첫 인사') && t2.length <= 60, J(t2));
  const t3 = sheet.conversationText([{ role: 'char', data: '나'.repeat(100) }], { fromIndex: 0, toIndex: 0, maxChars: 30, charName: 'x' });
  ck('대화 — 한 메시지가 상한보다 길면 끝부분', t3.length <= 30 && t3.endsWith('나'.repeat(10)), J(t3));
  ck('대화 — 글자 아닌 메시지는 건너뛴다', sheet.conversationText([{ role: 'user', data: null }, { role: 'user', data: 'a' }], { fromIndex: 0, toIndex: 1, maxChars: 100, charName: 'x' }) === '유저: a', '');
  const big = engine.reconcileState(cp(S0), { vars: { x: 1 }, meta: { turn: 1 } });
  for (let i = 0; i < 8; i++) {
    const id = `시트${i}이름이조금긴편이다`;
    big.sheets.slots[id] = Object.fromEntries(sheet.DEFAULT_SLOTS.map((s) => [s.id, '가'.repeat(s.max)]));
    big.sheets.prev[id] = Object.fromEntries(sheet.DEFAULT_SLOTS.map((s) => [s.id, '나'.repeat(s.max)]));
    big.sheets.last[id] = { turn: 1, outIndex: 1, why: '20턴마다 · 일단락' };
    big.sheets.seen[id] = 1;
  }
  for (let i = 0; i < 20; i++) big.sheets.notes.push({ turn: i, id: `시트${i % 8}이름이조금긴편이다`, text: '다'.repeat(60) });
  const size = JSON.stringify(big.sheets).length;
  ck('크기(설계 §17) — 시트 8 × 기본 틀 가득 + prev 가득 + 메모 20줄 < 20,000자', size < 20000, String(size));
});

// ═══════════════ ⑤ 되감기 짝·세션 흐름 (작업 5) ═══════════════
const SK = { ...cp(S0), sheets: { items: [{ id: '노엘', keepOnRewind: true }] }, checkpoint: {} };
guard('⑤ 되감기', () => {
  const cpm = SC.require('checkpoint');
  const st = engine.reconcileState(cp(SK), { vars: { x: 1 }, meta: { turn: 5 } });
  st.sheets.slots = { 리비아: { 관계: '경계' }, 노엘: { 마음: '평온' } };
  const snap = cpm.snapshot(st);
  st.sheets.slots = { 리비아: { 관계: '연인' }, 노엘: { 마음: '각성', 몸: '흉터' } };
  ck('저장 칸은 깊은 사본 (뒤에 칸을 바꿔도 안 변한다)', snap.sheets && snap.sheets.리비아.관계 === '경계', J(snap.sheets));
  st.sheets.prev = { 리비아: { 관계: '경계' } };
  st.sheets.notes = [{ turn: 6, id: '리비아', text: 'x' }];
  st.meta.turn = 9;
  st.meta.sheetQueue = [{ ids: null, why: '명령' }];
  cpm.restore(cp(SK), st, snap);
  ck('되감기 — 칸은 저장 때로, keepOnRewind 시트(노엘)는 지금 칸', J(st.sheets.slots) === J({ 리비아: { 관계: '경계' }, 노엘: { 마음: '각성', 몸: '흉터' } }), J(st.sheets.slots));
  ck('되감기 — prev·메모·큐를 비우고 lastTurn = 그 턴, cutPending·sheetRewound', J(st.sheets.prev) === '{}' && J(st.sheets.notes) === '[]' && st.sheets.lastTurn === 9
    && st.sheets.cutPending === true && st.meta.sheetRewound === true && st.meta.sheetQueue === undefined, J({ sh: st.sheets, q: st.meta.sheetQueue, rw: st.meta.sheetRewound }));
  const st2 = engine.reconcileState(cp(SK), { vars: { x: 1 }, meta: { turn: 5 } });
  st2.sheets.slots = { 리비아: { 관계: '연인' } };
  const old = cpm.snapshot(st2); delete old.sheets;
  cpm.restore(cp(SK), st2, old);
  ck('옛 칸(sheets 키 없음) 되감기는 칸을 안 건드린다', J(st2.sheets.slots) === J({ 리비아: { 관계: '연인' } }), J(st2.sheets.slots));
  const NS = cp(S); delete NS.sheets;
  ck('시트 없는 봇의 체크포인트 칸에 sheets 키가 안 생긴다', !('sheets' in cpm.snapshot(engine.initState(NS, { rng }))), '');
  const SL = { ...cp(SK), rules: { onTurn: [], events: [
    { id: 'ask', when: 'x == 3', effects: [{ sheet: true }] },
    { id: 'die', when: 'x == 3', effects: [{ checkpoint: 'load' }] },
  ] } };
  const s0 = engine.initState(SL, { rng });
  s0.sheets.slots = { 리비아: { 관계: '경계' } };
  s0.checkpoints = { main: cpm.snapshot(s0) };
  s0.sheets.slots = { 리비아: { 관계: '연인' } };
  s0.vars.x = 3;
  const r = cycle(SL, s0, { seen: ['리비아'], moment: true });
  ck('엔진 — 되감은 턴엔 due 없음(같은 턴의 sheet 효과도), 칸은 저장 때로', r.out.meta.sheetDue === undefined && r.out.meta.sheetQueue === undefined && r.out.meta.sheetRewound === undefined
    && J(r.out.sheets.slots) === J({ 리비아: { 관계: '경계' } }) && r.out.sheets.cutPending === true, J({ due: r.out.meta.sheetDue, sh: r.out.sheets }));
  // 최종 검토 중요 3 — 응답 단계 되감기 턴에 보조가 얹은 메모는 지워진 시간선의 일이다 (되감은 뒤에 들어가면 다음 갱신 재료로 남는다)
  const SQ = { ...cp(SK), rules: { onTurn: [], events: [{ id: 'die', when: 'x == 3', effects: [{ checkpoint: 'load' }] }] } };
  const q0 = engine.initState(SQ, { rng });
  q0.checkpoints = { main: cpm.snapshot(q0) };
  q0.vars.x = 3;
  const q = cycle(SQ, q0, { seen: ['리비아'], notes: { 리비아: '칼에 찔려 쓰러졌다' } });
  ck('★ 응답 단계 되감기 — 그 턴 메모는 남지 않는다', J(q.out.sheets.notes) === '[]', J(q.out.sheets.notes));
  const SA = { ...cp(SK), actions: [{ id: 'back', label: '회귀', mode: 'oneshot', effects: [{ checkpoint: 'load' }] }] };
  const a0 = engine.initState(SA, { rng });
  a0.checkpoints = { main: cpm.snapshot(a0) };
  const armedBack = engine.toggleAction(SA, a0, 'back');
  const a = cycle(SA, armedBack.state, { seen: ['리비아'], notes: { 리비아: '새 아침에 깨어났다' } });
  ck('전송 단계 되감기(액션) — 그 응답은 새 시간선이라 메모가 남는다', armedBack.armed === true && a.out.sheets.notes.length === 1 && a.out.sheets.notes[0].text === '새 아침에 깨어났다', J({ armed: armedBack.armed, n: a.out.sheets.notes }));
});
asyncTests.push(['⑤ 세션', async () => {
  const { SimSession } = SC.require('session');
  const { MapBackend } = SC.require('store');
  const cpm = SC.require('checkpoint');
  // 되감기 자리 → cut
  const SL = { ...cp(SK), rules: { onTurn: [], events: [{ id: 'die', when: 'x == 3', effects: [{ checkpoint: 'load' }] }] } };
  const sA = new SimSession(cp(SL), new MapBackend(), { chatId: 'cA' });
  await sA.init(-1);
  sA.current.checkpoints = { main: cpm.snapshot(sA.current) };
  sA.current.vars.x = 3;
  await sA.onSend(4, '죽는다');
  await sA.onOutput(5, null);
  const outA = await sA.store.load('out', 5);
  ck('세션 — 되감기가 돈 응답의 outIndex가 cut, cutPending은 지운다', outA.sheets.cut === 5 && outA.sheets.cutPending === undefined, J(outA.sheets));
  // 최종 검토 보류 3 → 발견 — 전송 단계 되감기(액션·선택지)면 그 응답은 되감은 뒤 쓰인 새 시간선의 첫 장면이다. 다음 갱신 대화에 들어가야 한다
  const SA = { ...cp(SK), actions: [{ id: 'back', label: '회귀', mode: 'oneshot', effects: [{ checkpoint: 'load' }] }] };
  const sB = new SimSession(cp(SA), new MapBackend(), { chatId: 'cB' });
  await sB.init(-1);
  sB.current.checkpoints = { main: cpm.snapshot(sB.current) };
  sB.current = engine.toggleAction(SA, sB.current, 'back').state;
  await sB.onSend(4, '회귀한다', { seenSheets: ['리비아'] });
  await sB.onOutput(5, null);
  const outB = await sB.store.load('out', 5);
  ck('★ 세션 — 전송 단계 되감기는 cut이 그 응답 앞(유저 글 자리) — 첫 장면이 다음 갱신 대화에 든다', outB.sheets.cut === 4 && outB.sheets.cutPending === undefined, J(outB.sheets));
  // 갱신 뒤 같은 자리 리롤 → 칸이 갱신 전으로
  const back = new MapBackend();
  const s = new SimSession(cp(S0), back, { chatId: 'c1' });
  await s.init(-1);
  await s.onSend(0, '안녕', { seenSheets: ['리비아'] });
  await s.onOutput(1, null);
  const o1 = await s.store.load('out', 1);
  sheet.applyUpdate(o1, ['리비아'], { 리비아: { 관계: '연인' } }, { turn: 0, outIndex: 1, why: '명령' });
  await s.store.save('out', 1, o1); s.current = o1;
  await s.onOutput(1, null);
  const o1b = await s.store.load('out', 1);
  ck('세션 — 갱신을 얹은 뒤 같은 자리 리롤은 칸이 갱신 전으로', J(o1b.sheets.slots) === '{}' && o1b.sheets.last.리비아 === undefined, J(o1b.sheets));
  // 다시 얹고 세이브 왕복·분기 상속
  sheet.applyUpdate(o1b, ['리비아'], { 리비아: { 관계: '연인' } }, { turn: 0, outIndex: 1, why: '명령' });
  await s.store.save('out', 1, o1b); s.current = o1b;
  const data = await s.exportData(1);
  const s2 = new SimSession(cp(S0), new MapBackend(), { chatId: 'c1' });
  await s2.importData(data, 1);
  const o2 = await s2.store.load('out', 1);
  ck('세션 — 세이브 왕복(같은 채팅)에 칸이 실린다', o2 && J(o2.sheets.slots) === J({ 리비아: { 관계: '연인' } }), J(o2 && o2.sheets));
  const s3 = new SimSession(cp(S0), back, { chatId: 'c2' });
  await s3.inheritFrom(s.store.p, 1);
  const o3 = await s3.store.load('out', 1);
  ck('세션 — 분기 상속(inheritFrom)에 칸이 따라온다', o3 && J(o3.sheets.slots) === J({ 리비아: { 관계: '연인' } }), J(o3 && o3.sheets));
  // 패널 보정 뒤 다음 전송
  sheet.setSlot(s.current, '리비아', '몸', '붕대', sheet.DEFAULT_SLOTS);
  await s.store.save('out', 1, s.current);
  await s.onSend(2, '다음', { seenSheets: ['리비아'] });
  const send2 = await s.store.load('send', 2);
  ck('세션 — 패널에서 고친 칸이 다음 전송 상태에 실린다', send2.sheets.slots.리비아.몸 === '붕대' && send2.sheets.slots.리비아.관계 === '연인', J(send2.sheets.slots));
}]);

// ═══════════════ ⑤-2 지금 칸 보기 (실기 2026-11-29 — 편집기에서 갱신된 글을 볼 곳이 없었다) ═══════════════
{
  const cfg = sheet.sheetsConfig({ sheets: { items: [{ id: '나무', slots: [{ id: '잎', desc: '', max: 80 }, { id: '뿌리', desc: '', max: 80 }] }] } });
  const st = { sheets: {
    slots: { 기가차드: { 몸: '팔이\n뻐근하다', 관계: '가이와 친해짐', 없는칸: '틀 밖', 마음: '  ' }, 나무: { 뿌리: '깊다', 잎: '' } },
    last: { 기가차드: { turn: 28, why: '명령' }, 빈시트: { turn: 3, why: '5턴마다' } } } };
  const v = sheet.slotView(st, cfg);
  ck('★ 지금 칸 보기 — 틀 순서로, 빈 칸·틀 밖 칸은 빼고 한 줄로 (프롬프트에 붙는 것과 같다)',
    J(v.기가차드 && v.기가차드.slots) === J([{ id: '관계', text: '가이와 친해짐' }, { id: '몸', text: '팔이 뻐근하다' }]), J(v.기가차드));
  ck('★ 지금 칸 보기 — 마지막 갱신 턴·이유', v.기가차드?.turn === 28 && v.기가차드?.why === '명령', J(v.기가차드));
  ck('시트별 틀을 따른다 · 갱신 기록이 없으면 턴 null', J(v.나무) === J({ slots: [{ id: '뿌리', text: '깊다' }], turn: null, why: '' }), J(v.나무));
  ck('갱신은 했는데 칸이 다 빈 시트도 나온다 (빈 목록)', J(v.빈시트) === J({ slots: [], turn: 3, why: '5턴마다' }), J(v.빈시트));
  ck('시트 기능 꺼짐·상태 없음이면 빈 것', J(sheet.slotView(st, null)) === '{}' && J(sheet.slotView(null, cfg)) === '{}' && J(sheet.slotView({}, cfg)) === '{}', '');
  const view = sheet.slotView(st, cfg);
  ck('지금 칸 보기는 상태를 안 바꾼다', st.sheets.slots.기가차드.몸 === '팔이\n뻐근하다' && view !== st.sheets.slots, '');
}

// ═══════════════ ⑥ 편집기 [시트] 탭·기능 지도·번들 조각 (작업 9) ═══════════════
// 가짜 DOM — test-featuremap과 같은 것 (편집기를 실제로 만들어 [시트] 탭을 눌러 본다)
function makeDom() {
  const mkEl = (tag) => {
    const el = {
      tagName: String(tag).toUpperCase(), nodeType: 1, children: [], childNodes: [],
      style: { cssText: '' }, dataset: {}, attrs: {}, _text: '',
      className: '', value: '', checked: false, open: false, disabled: false,
      classList: {
        add(...c) { for (const x of c) if (!el.className.split(' ').includes(x)) el.className = (el.className + ' ' + x).trim(); },
        remove(...c) { el.className = el.className.split(' ').filter((x) => !c.includes(x)).join(' '); },
        contains: (c) => el.className.split(' ').includes(c),
        toggle(c, on) { if (on === false || (on === undefined && el.classList.contains(c))) el.classList.remove(c); else el.classList.add(c); },
      },
      setAttribute(k, v) { el.attrs[k] = String(v); if (k === 'open') el.open = true; if (k === 'disabled') el.disabled = true; },
      getAttribute: (k) => (k in el.attrs ? el.attrs[k] : null),
      removeAttribute(k) { delete el.attrs[k]; },
      appendChild(c) { el.children.push(c); el.childNodes.push(c); c.parentNode = el; return c; },
      append(...cs) { for (const c of cs) el.appendChild(c); },
      insertBefore(c, ref) { const i = el.children.indexOf(ref); el.children.splice(i < 0 ? el.children.length : i, 0, c); el.childNodes = el.children; c.parentNode = el; return c; },
      removeChild(c) { const i = el.children.indexOf(c); if (i >= 0) { el.children.splice(i, 1); el.childNodes = el.children; } return c; },
      remove() { if (el.parentNode) el.parentNode.removeChild(el); },
      addEventListener() {}, removeEventListener() {}, focus() {}, blur() {}, click() { el.onclick?.({ preventDefault() {} }); },
      scrollIntoView() {}, getBoundingClientRect: () => ({ top: 0, left: 0, width: 200, height: 30, bottom: 30, right: 200 }),
      setPointerCapture() {}, releasePointerCapture() {},
      replaceChildren(...cs) { el.children = []; el.childNodes = []; for (const c of cs) el.appendChild(c); },
      prepend(...cs) { el.children.unshift(...cs); el.childNodes = el.children; },
      querySelector: () => null, querySelectorAll: () => [],
      closest: () => null, contains: () => false,
      cloneNode: () => mkEl(tag),
    };
    Object.defineProperty(el, 'textContent', {
      get() { return el._text + el.children.map((c) => c.textContent ?? '').join(''); },
      set(v) { el._text = String(v); el.children = []; el.childNodes = []; },
    });
    Object.defineProperty(el, 'innerHTML', { get: () => el._html ?? '', set(v) { el._html = String(v); el.children = []; el.childNodes = []; } });
    Object.defineProperty(el, 'firstChild', { get: () => el.children[0] ?? null });
    Object.defineProperty(el, 'lastChild', { get: () => el.children[el.children.length - 1] ?? null });
    return el;
  };
  const doc = {
    createElement: mkEl, createElementNS: (_ns, tag) => mkEl(tag),
    createTextNode: (t) => { const n = mkEl('#text'); n.nodeType = 3; n._text = String(t); return n; },
    createDocumentFragment: () => mkEl('#frag'),
    getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
  };
  doc.body = mkEl('body'); doc.head = mkEl('head'); doc.documentElement = mkEl('html');
  return doc;
}
const findAll = (root, pred, out = []) => { for (const c of root.children || []) { if (pred(c)) out.push(c); findAll(c, pred, out); } return out; };
const byClass = (root, cls) => findAll(root, (e) => (e.className || '').split(' ').includes(cls));
const btnText = (root, text) => findAll(root, (e) => e.tagName === 'BUTTON' && (e.textContent || '').includes(text));
const tick = () => new Promise((r) => setTimeout(r, 0));
asyncTests.push(['⑥ 편집기', async () => {
  const E = SC.require('editor');
  const PM = SC.require('patch');
  const BM = SC.require('bundle');
  ck('TAB_SLICES.sheets = { keys: [sheets], label: 시트 }', !!E.TAB_SLICES?.sheets && J(E.TAB_SLICES.sheets.keys) === J(['sheets']) && E.TAB_SLICES.sheets.label === '시트', J(E.TAB_SLICES && E.TAB_SLICES.sheets));
  ck('★ [시트] 탭 CSS — 경고 색·마커 줄·찾은 시트 (사소 14)', /\.sce \.sce-sheet-warn \{[^}]*color:var\(--sce-warning\)/.test(src) && /\.sce \.sce-sheet-mark-row \{/.test(src)
    && /\.sce \.sce-sheet-item \{/.test(src), '');
  ck('schemaIsBlank({ sheets: {} })는 거짓', E.schemaIsBlank({ sheets: {} }) === false, '');
  const only = { simcore: '0.1', meta: { name: 'n' }, vars: [], sheets: {} };
  ck('★ 변수 0개 + sheets만 — activeSections에 시트, 설치 검증 통과', V.activeSections(only).includes('시트') && V.validateSchema(cp(only)).ok, J(V.validateSchema(cp(only)).errors));
  ck('★ FEATURE_MAP에 시트 — [시트] 탭, sheets: {}면 켜짐', E.FEATURE_MAP.some((f) => f.id === 'sheets' && f.where === '[시트] 탭' && f.on({ sheets: {} }) && !f.on({})), '');
  ck('★ 패치 표 — sheets는 [시트] 탭에서', PM.UNSUPPORTED_HINT?.sheets === '[시트] 탭', J(PM.UNSUPPORTED_HINT && PM.UNSUPPORTED_HINT.sheets));
  // 번들 조각 — 시트 탭이 키 단위로 실린다 (계획 정한 것)
  const schemaP = { simcore: '0.1', meta: { name: 'p' }, vars: [{ id: 'x', label: 'x', type: 'int', init: 1 }], sheets: { every: 10 } };
  const charP = { name: 'p', globalLore: [{ comment: '⚙simcore', key: '__simcore_never__', content: J(schemaP), mode: 'normal', insertorder: 100 }] };
  const pk = BM.pickables(charP);
  ck('★ 번들 조각 고르기에 시트 탭', (pk.tabs || []).some((t) => t.key === 'sheets'), J((pk.tabs || []).map((t) => t.key)));
  const piece = BM.buildPiece(charP, { tabs: ['sheets'], items: {}, lore: [], regex: [] }, { id: 'b_sheet001', rev: 1, name: '시트 조각', note: '' });
  ck('★ 시트 탭만 고른 조각이 혼자 검증을 통과', piece.errors.length === 0 && piece.data?.schema?.sheets?.every === 10, J({ e: piece.errors, s: piece.data && piece.data.schema }));

  // 가짜 DOM 위의 진짜 편집기
  const saved = { document: global.document, window: global.window, navigator: global.navigator };
  let copied = null;
  global.document = makeDom();
  global.window = { addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
    getComputedStyle: () => ({ getPropertyValue: () => '' }), requestAnimationFrame: (f) => f(), setTimeout, clearTimeout };
  Object.defineProperty(global, 'navigator', { value: { clipboard: { writeText: async (t) => { copied = t; } } }, configurable: true, writable: true });
  let latest = null;
  const c = document.createElement('div');
  const SRC = { 세라: [{ where: 'desc', label: '카드 설명', cbsBlocks: 2, unclosed: false }, { where: 'lore', label: '세라 보충', cbsBlocks: 0, unclosed: true }],
    리비아: [{ where: 'persona', label: '리비아', cbsBlocks: 0, unclosed: false }] };
  const NOW = { 세라: { slots: [{ id: '관계', text: '주인공에게 마음을 열기 시작함' }, { id: '몸', text: '왼팔 붕대, 회복 중' }], turn: 28, why: '명령' } };
  E.createSchemaEditor(c, { simcore: '0.1', meta: { name: '편집 시험' }, vars: [{ id: 'x', label: 'x', type: 'int', init: 1 }] },
    { onChange: (s) => { latest = s; }, floor: 'deep', sheetSources: async () => SRC, sheetNow: async () => NOW });
  const tabBtn = findAll(c, (e) => e.tagName === 'BUTTON' && (e.className || '').includes('sce-tab') && (e.textContent || '').trim().includes('시트'))[0];
  ck('★ [시트] 탭 버튼이 있다', !!tabBtn, String(findAll(c, (e) => (e.className || '').includes('sce-tab')).map((e) => e.textContent).join('|')).slice(0, 300));
  if (tabBtn) {
    tabBtn.click(); await tick();
    const onBtn = btnText(c, '시트 켜기')[0];
    ck('꺼진 탭 — [시트 켜기]', !!onBtn, '');
    onBtn?.click(); await tick(); await tick();
    ck('★ 켜기 → 스키마에 sheets: {}', latest && latest.sheets && J(latest.sheets) === '{}', J(latest && latest.sheets));
    await tick(); await tick();
    const found = byClass(c, 'sce-sheet-found')[0];
    const ft = found ? found.textContent : '';
    ck('★ 찾은 시트 — 어디서·조건 블록 수·같은 이름 두 곳·닫히지 않은 {{#', ft.includes('🪪 세라') && ft.includes('카드 설명') && ft.includes('세라 보충') && ft.includes('조건 블록 2개')
      && ft.includes('같은 이름이 2곳') && ft.includes('닫히지 않은'), ft.slice(0, 300));
    // 실기 2026-11-29 — 갱신된 글을 편집기에서 볼 곳이 없었다 / 번호 섹션이 2열 격자에서 제목 칸으로 흘러들었다 / 틀 칸이 세로로 길었다
    const nowBox = byClass(c, 'sce-sheet-now');
    ck('★ 찾은 시트 — 이 채팅의 지금 칸이 보인다 (칸 이름: 글 · 몇 턴 · 왜)', ft.includes('관계: 주인공에게 마음을 열기 시작함') && ft.includes('몸: 왼팔 붕대, 회복 중')
      && ft.includes('28턴') && ft.includes('명령') && nowBox.length === 2, ft.slice(0, 500));
    ck('★ 찾은 시트 — 아직 갱신 전인 시트는 그렇다고 쓴다', ft.includes('🪪 리비아') && /리비아[^🪪]*아직 갱신 전/.test(ft), ft.slice(0, 500));
    const sheetWrap = byClass(c, 'sce-sheets')[0];
    const secs = sheetWrap ? findAll(sheetWrap, (e) => e.tagName === 'SECTION' && (e.className || '').split(' ').includes('sce-board-section')) : [];
    const cls = (e) => (e && e.className || '').split(' ');
    ck('★ [시트] 탭 번호 섹션 — 제목 칸·본문 칸 둘뿐 (2열 격자에 본문이 제목 칸으로 흘러들지 않게)', secs.length >= 6
      && secs.every((s) => s.children.length === 2 && cls(s.children[0]).includes('sce-board-section-head') && cls(s.children[1]).includes('sce-board-section-body')),
      J(secs.map((s) => s.children.map((k) => k.className || k.tagName))));
    const rows = byClass(c, 'sce-sheet-slot-row');
    const head = byClass(c, 'sce-sheet-slot-head')[0];
    ck('★ 틀 칸은 한 줄 — 칸마다 입력 셋(이름·무엇·상한) + ✕, 이름표는 머리줄에 한 번', rows.length === 5
      && rows.every((r) => r.children.length === 4 && r.children.slice(0, 3).every((k) => k.tagName === 'INPUT') && r.children[3].tagName === 'BUTTON')
      && !!head && ['칸 이름', '무엇', '글자 상한'].every((t) => head.textContent.includes(t)),
      J(rows.map((r) => r.children.map((k) => k.tagName))));
    ck('★ 틀 칸 줄 CSS — 격자(가로 한 줄)', /\.sce \.sce-sheet-slot-row, \.sce \.sce-sheet-slot-head \{[^}]*display:grid/.test(src), '');
    const nameIn = byClass(c, 'sce-sheet-name')[0];
    const copyBtn = byClass(c, 'sce-sheet-copy')[0];
    nameIn.value = '리비아'; nameIn.oninput();
    const markText = byClass(c, 'sce-sheet-marker')[0]?.textContent;
    ck('★ 마커 만들기 — 이름 → ⟦시트:리비아⟧, 복사 버튼 풀림', markText === '⟦시트:리비아⟧' && copyBtn.disabled === false, J({ markText, d: copyBtn && copyBtn.disabled }));
    await copyBtn.onclick(); await tick();
    ck('복사 — 클립보드에 마커 그대로', copied === '⟦시트:리비아⟧', String(copied));
    nameIn.value = 'a:b'; nameIn.oninput();
    ck('★ 이름 규칙 위반이면 복사 버튼이 잠긴다', copyBtn.disabled === true && byClass(c, 'sce-sheet-marker')[0]?.textContent === '⟦시트:이름⟧', '');
    const every = byClass(c, 'sce-sheet-every')[0];
    every.value = '20'; every.onchange(); await tick();
    const minGap = byClass(c, 'sce-sheet-mingap')[0];
    minGap.value = '3'; minGap.onchange(); await tick();
    ck('★ N턴·최소 간격 → 스키마 반영 + 검증 통과', latest?.sheets?.every === 20 && latest?.sheets?.minGap === 3 && V.validateSchema(cp(latest)).ok, J({ s: latest && latest.sheets, e: V.validateSchema(cp(latest)).errors }));
    // 사소 14 — 최소 간격 칸을 비우면 기본(5)이다. 0(간격 없음)으로 읽지 않는다
    const mg2 = byClass(c, 'sce-sheet-mingap')[0];
    mg2.value = ''; mg2.onchange(); await tick();
    ck('★ 최소 간격 칸을 비우면 기본(5)으로 — 0이 아니다', latest?.sheets?.minGap === undefined, J(latest && latest.sheets));
    const mg3 = byClass(c, 'sce-sheet-mingap')[0];
    mg3.value = '3'; mg3.onchange(); await tick();
    // 틀 칸 더하기·빼기 — 2~8 경계
    for (let i = 0; i < 6; i++) { const add = byClass(c, 'sce-sheet-slot-add')[0]; if (add && !add.disabled) add.onclick(); await tick(); }
    const add8 = byClass(c, 'sce-sheet-slot-add')[0];
    ck('★ 기본 틀 칸 더하기 — 8칸에서 멈춘다', latest?.sheets?.slots?.length === 8 && add8 && add8.disabled === true, String(latest && latest.sheets && latest.sheets.slots && latest.sheets.slots.length));
    for (let i = 0; i < 8; i++) { const del = byClass(c, 'sce-sheet-slot-del').find((d) => !d.disabled); if (del) del.onclick(); await tick(); }
    const dels = byClass(c, 'sce-sheet-slot-del');
    ck('★ 칸 빼기 — 2칸에서 멈추고 ✕가 잠긴다', latest?.sheets?.slots?.length === 2 && dels.length === 2 && dels.every((d) => d.disabled), String(latest && latest.sheets && latest.sheets.slots && latest.sheets.slots.length));
    ck('틀을 바꿔도 검증 통과', V.validateSchema(cp(latest)).ok, J(V.validateSchema(cp(latest)).errors));
  }
  global.document = saved.document; global.window = saved.window;
  Object.defineProperty(global, 'navigator', { value: saved.navigator, configurable: true, writable: true });
}]);

(async () => {
  for (const [label, fn] of asyncTests) { try { await fn(); } catch (e) { ck(`${label} — 예외 없이 돈다`, false, e.message); } }
  let p = 0, f = 0;
  for (const [ok, n, x] of R) { console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `→ ${x}`); ok ? p++ : f++; }
  console.log(`\n${p} passed, ${f} failed`);
  process.exit(f ? 1 : 0);
})();
