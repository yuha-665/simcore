// SimCore 테스트 — 모의 리스 파이프라인 포함
// 실행: node test/run-tests.js

const assert = require('assert');
const { evaluate, referencedVars, ExprError } = require('../core/expr');
const { seededRng } = require('../core/rng');
const { validateSchema } = require('../core/validate');
const engine = require('../core/engine');
const { SimSession } = require('../core/session');
const { MapBackend } = require('../core/store');
const { renderStatusHtml, scopeCss, buildStatusCss } = require('../core/render');
const FIXTURE = require('./fixture-estate');
const bibleMod = require('../core/bible');
const sampleMod = require('../core/sample');
const rngMod = require('../core/rng');

// 큐 기반 하네스 — async 테스트를 순차 실행
const queue = [];
function test(name, fn) { queue.push({ kind: 'test', name, fn }); }
function section(name) { queue.push({ kind: 'section', name }); }
const deep = (a, b, msg) => assert.deepStrictEqual(a, b, msg);
const eq = (a, b, msg) => assert.strictEqual(a, b, msg);
const throws = (fn, msg) => assert.throws(fn, msg);

// 스키마는 매 테스트에서 오염 없이 쓰도록 클론 헬퍼
const fx = () => JSON.parse(JSON.stringify(FIXTURE));

// ═══════════════════════ 1. 표현식 ═══════════════════════
section('표현식 파서/평가기');

const L = (env) => (name) => env[name];

test('산술과 우선순위', () => {
  eq(evaluate('2 + 3 * 4', L({})), 14);
  eq(evaluate('(2 + 3) * 4', L({})), 20);
  eq(evaluate('10 % 3', L({})), 1);
  eq(evaluate('-5 + 3', L({})), -2);
});

test('비교/논리/3항', () => {
  eq(evaluate('3 > 2 and 1 <= 1', L({})), 1);
  eq(evaluate('not (1 == 1)', L({})), 0);
  eq(evaluate("food <= 0 and not famine", L({ food: 0, famine: false })), 1);
  eq(evaluate("loyalty < 30 ? 'low' : 'ok'", L({ loyalty: 10 })), 'low');
});

test('문자열 비교/연결', () => {
  eq(evaluate("season == '봄'", L({ season: '봄' })), 1);
  eq(evaluate("'계절: ' + season", L({ season: '여름' })), '계절: 여름');
});

test('함수: round/clamp/min/max', () => {
  eq(evaluate('round(2.5)', L({})), 3);
  eq(evaluate('clamp(150, 0, 100)', L({})), 100);
  eq(evaluate('min(3, 7, 1)', L({})), 1);
  eq(evaluate('max(3, 7)', L({})), 7);
});

test('rand는 시드 결정적', () => {
  const a = evaluate('rand(1, 100)', L({}), seededRng('c1', 5, 'x'));
  const b = evaluate('rand(1, 100)', L({}), seededRng('c1', 5, 'x'));
  const c = evaluate('rand(1, 100)', L({}), seededRng('c1', 6, 'x'));
  eq(a, b, '같은 시드 = 같은 값');
  assert.notStrictEqual(a, c, '다른 인덱스 = 다른 값(확률적이지만 이 시드에선 상이)');
  assert.ok(a >= 1 && a <= 100);
});

test('알 수 없는 변수/함수는 에러', () => {
  throws(() => evaluate('ghost + 1', L({})));
  throws(() => evaluate('hack("x")', L({})));
});

test('referencedVars 추출', () => {
  deep(referencedVars('round(population * 0.3) - military * 2').sort(), ['military', 'population']);
});

test('0 나눗셈은 0 (봇 생존)', () => {
  eq(evaluate('10 / 0', L({})), 0);
});

// ═══════════════════════ 2. 스키마 검증 ═══════════════════════
section('스키마 검증');

test('픽스처는 오류 없이 통과', () => {
  const r = validateSchema(fx());
  deep(r.errors, [], JSON.stringify(r.errors));
  eq(r.ok, true);
});

test('알 수 없는 변수 참조 검출 (위치 포함)', () => {
  const s = fx();
  s.derived.push({ id: 'bad', expr: 'ghost * 2' });
  const r = validateSchema(s);
  eq(r.ok, false);
  assert.ok(r.errors.some((e) => e.path === '$.derived[2].expr' && e.msg.includes('ghost')));
});

test('enum init 오류 / 중복 id / when의 rand 금지', () => {
  const s = fx();
  s.vars.push({ id: 'weather', type: 'enum', enum: ['맑음', '비'], init: '눈' });
  s.vars.push({ id: 'gold', type: 'int', init: 0 });
  s.rules.events[0].when = 'rand(1,2) > 1';
  const r = validateSchema(s);
  assert.ok(r.errors.some((e) => e.msg.includes('눈')));
  assert.ok(r.errors.some((e) => e.msg.includes('중복')));
  assert.ok(r.errors.some((e) => e.msg.includes('rand')));
});

test('변수 description 키: desc가 비면 옮기고, 둘 다 있으면 desc 유지 + 경고, 모르는 키 경고 (v1.14.2)', () => {
  const s = fx();
  s.vars.push({ id: 'k1', type: 'int', init: 0, label: '옮김', description: '영문 설명' });
  s.vars.push({ id: 'k2', type: 'int', init: 0, label: '둘 다', description: '무시될 글', desc: '실제 설명란' });
  s.vars.push({ id: 'k3', type: 'int', init: 0, label: '오타', discription: 'x', _note: '메모는 통과' });
  const r = validateSchema(s);
  eq(r.ok, true, '전부 경고이지 오류가 아니다');
  const k1 = s.vars.find((v) => v.id === 'k1');
  eq(k1.desc, '영문 설명', 'desc가 비면 description을 desc로 옮긴다');
  eq('description' in k1, false, '옮긴 뒤 description은 지운다');
  assert.ok(r.warnings.some((w) => w.path === '$.vars[' + (s.vars.length - 3) + ']' && w.msg.includes('옮겼습니다')));
  const k2 = s.vars.find((v) => v.id === 'k2');
  eq(k2.desc, '실제 설명란', '둘 다 있으면 desc를 지킨다');
  eq(k2.description, '무시될 글', '둘 다 있으면 description은 손대지 않는다');
  assert.ok(r.warnings.some((w) => w.path === '$.vars[' + (s.vars.length - 2) + ']' && w.msg.includes('읽지 않습니다')));
  const p3 = '$.vars[' + (s.vars.length - 1) + ']';
  assert.ok(r.warnings.some((w) => w.path === p3 && w.msg.includes("'discription'")), '오타 키는 알 수 없는 키 경고');
  assert.ok(!r.warnings.some((w) => w.path === p3 && w.msg.includes("'_note'")), '밑줄 키는 메모로 보고 넘어간다');
  // 픽스처의 정상 변수들엔 모르는 키 경고가 하나도 없어야 한다
  assert.ok(!r.warnings.some((w) => w.msg.includes('알 수 없는 키') && w.path !== p3), '정상 변수 오탐 없음');
});

test('허용 목록 캡 누락: 범위(min/max)가 있으면 경고 없음, 둘 다 없으면 경고', () => {
  // v0.38 동작: min/max 범위나 maxDelta 중 하나라도 있으면 통제 가능으로 본다
  const s = fx();
  delete s.updater.allow[0].maxDelta; // gold는 min:0이 있음 → 경고 없어야 함
  const r = validateSchema(s);
  eq(r.ok, true);
  assert.ok(!r.warnings.some((w) => w.path.includes('allow[0]')), 'min이 있으면 경고 없음');
  // 범위도 한도도 없는 변수는 경고
  s.vars.push({ id: 'freeval', type: 'int', init: 0, label: '자유값' });
  s.updater.allow.push({ id: 'freeval' });
  const r2 = validateSchema(s);
  eq(r2.ok, true);
  assert.ok(r2.warnings.some((w) => w.msg.includes('maxDelta')), '무제한 변수는 경고');
});

test('mentions 낱말이 표시 형식(format)에 포함되면 경고 — 대장간 사고 재현', () => {
  const s = fx();
  // gold의 format "{v}G"에 "G"가 아니라, 실측 사고 그대로: format에 단위 낱말
  s.vars.find((v) => v.id === 'gold').format = '{v}골드';
  s.updater.allow[0].mentions = ['입금', '골드'];
  const r = validateSchema(s);
  eq(r.ok, true);
  assert.ok(r.warnings.some((w) => w.msg.includes('표시 형식')), '단위 낱말 경고');
  // 거래 표현만 남기면 경고 없음
  s.updater.allow[0].mentions = ['입금', '출금'];
  const r2 = validateSchema(s);
  assert.ok(!r2.warnings.some((w) => w.msg.includes('표시 형식')), '정상 낱말은 통과');
});

test('mentions format 린트: 내장 템플릿 11종 오탐 0', () => {
  const { TEMPLATES } = require('../core/templates');
  for (const [key, t] of Object.entries(TEMPLATES)) {
    const r = validateSchema(t.schema);
    const hits = r.warnings.filter((w) => w.msg.includes('표시 형식'));
    eq(hits.length, 0, `${key} 템플릿에서 오탐: ${hits.map((h) => h.msg).join(' / ')}`);
  }
});

// ── whenArmed (액션 잠금) — v0.39 ──
function armFx() {
  return {
    simcore: '0.1', meta: { name: '액션잠금' },
    vars: [{ id: 'money', label: '금고', type: 'int', init: 100, min: 0 }],
    actions: [
      { id: 'pay', label: '지불', mode: 'oneshot' },
      { id: 'guard', label: '경계', mode: 'hold' },
    ],
    updater: { allow: [{ id: 'money', maxDelta: 1000, whenArmed: 'pay' }] },
    statusUI: { mode: 'auto', groups: [] },
  };
}

test('whenArmed: 검증 통과 + 없는 액션 id는 에러', () => {
  const s = armFx();
  eq(validateSchema(s).ok, true);
  s.updater.allow[0].whenArmed = 'ghost';
  const r = validateSchema(s);
  eq(r.ok, false);
  assert.ok(r.errors.some((e) => e.msg.includes('ghost')));
});

test('whenArmed: 액션 없이는 델타 무시 (게이트 닫힘)', () => {
  const s = armFx();
  const send = engine.sendPhase(s, engine.initState(s), {});
  const out = engine.outputPhase(s, send.state, { money: -50 }, {});
  eq(out.state.vars.money, 100, '잠긴 변수는 안 움직임');
});

test('whenArmed: oneshot 발동 턴 개방 → 지연 소급도 개방 → 다음 턴 폐쇄', () => {
  const s = armFx();
  const st = engine.initState(s);
  st.meta.armed.pay = true;
  const send = engine.sendPhase(s, st, {});
  eq(send.state.meta.armed.pay, undefined, 'oneshot은 전송 시 무장 해제');
  eq(send.state.meta.firedThisSend.pay, true, '발동 기록 남음');
  const out = engine.outputPhase(s, send.state, { money: -50 }, {});
  eq(out.state.vars.money, 50, '발동 턴에는 적용');
  // 지연/브리지 소급: turn++ 이후에도 다음 전송 전까지는 발동 기록이 살아 있다
  const late = engine.applyChangesToState(s, out.state, { money: -10 }, {});
  eq(late.state.vars.money, 40, '소급 적용도 개방');
  // 다음 턴: 발동 기록 리셋 → 다시 닫힘
  const send2 = engine.sendPhase(s, late.state, {});
  const out2 = engine.outputPhase(s, send2.state, { money: -50 }, {});
  eq(out2.state.vars.money, 40, '다음 턴은 폐쇄');
});

test('whenArmed: hold 무장 중엔 계속 개방, 해제하면 폐쇄', () => {
  const s = armFx();
  s.updater.allow[0].whenArmed = 'guard';
  const st = engine.initState(s);
  st.meta.armed.guard = true;
  let cur = st;
  for (let i = 0; i < 2; i++) {
    const send = engine.sendPhase(s, cur, {});
    cur = engine.outputPhase(s, send.state, { money: -10 }, {}).state;
  }
  eq(cur.vars.money, 80, '무장 유지 2턴 연속 적용');
  delete cur.meta.armed.guard;
  const send3 = engine.sendPhase(s, cur, {});
  eq(engine.outputPhase(s, send3.state, { money: -10 }, {}).state.vars.money, 80, '해제 후 폐쇄');
});

// ── 알 수 없는 키 — 모든 섹션 (v1.14.4) ──
test('알 수 없는 키: 섹션마다 경고, 아는 키·밑줄 키는 조용, 내장 템플릿 전부 오탐 0', () => {
  const { KNOWN_KEYS } = require('../core/validate');
  const s = fx();
  s.vars.push({ id: 'k_allow', type: 'int', init: 0, label: '허용 실험' });
  s.updater.allow.push({ id: 'k_allow', maxIncrease: 5, _memo: 'x' }); // (v1.14.5부터 같은 id 중복은 오류라 새 변수로)
  s.rules.events.push({ id: 'ev_bad', when: 'gold > 1', effects: [], cooldownTurns: 3, choices: [{ label: '가', effects: [], pick: 1 }] });
  s.actions.push({ id: 'act_bad', label: '테스트', mode: 'oneshot', keyword: ['x'] });
  s.checks = (s.checks || []).concat([{ id: 'chk_bad', label: '판정', roll: 'rand(1,20)', dice: 'd20', grades: [{ label: '성공', effects: [], bonus: 1 }] }]);
  s.directives.push({ id: 'dir_bad', when: 'true', text: 'x', prompt: 'y' });
  s.derived.push({ id: 'der_bad', expr: 'gold * 2', formula: 'x' });
  const r = validateSchema(s);
  eq(r.ok, true, JSON.stringify(r.errors));
  const has = (path, key) => r.warnings.some((w) => w.path === path && w.msg.includes("'" + key + "'") && w.msg.includes('알 수 없는 키'));
  const ai = s.updater.allow.length - 1, ei = s.rules.events.length - 1, ci = s.rules.events[ei].choices.length - 1;
  assert.ok(has('$.updater.allow[' + ai + ']', 'maxIncrease'), 'allow');
  assert.ok(!has('$.updater.allow[' + ai + ']', '_memo'), '밑줄 키는 메모');
  assert.ok(has('$.rules.events[' + ei + ']', 'cooldownTurns'), 'events');
  assert.ok(has('$.rules.events[' + ei + '].choices[' + ci + ']', 'pick'), 'choices');
  assert.ok(has('$.actions[' + (s.actions.length - 1) + ']', 'keyword'), 'actions');
  assert.ok(has('$.checks[' + (s.checks.length - 1) + ']', 'dice'), 'checks');
  assert.ok(has('$.checks[' + (s.checks.length - 1) + '].grades[0]', 'bonus'), 'grades');
  assert.ok(has('$.directives[' + (s.directives.length - 1) + ']', 'prompt'), 'directives');
  assert.ok(has('$.derived[' + (s.derived.length - 1) + ']', 'formula'), 'derived');
  // 아는 키 표에 적힌 키는 어떤 섹션에서도 경고가 없다
  for (const [sec, keys] of Object.entries(KNOWN_KEYS)) assert.ok(keys.every(([k]) => typeof k === 'string' && k), sec + ' 표 모양');
  // 내장 템플릿 전부 — 오탐 0
  const { TEMPLATES } = require('../core/templates');
  for (const [name, t] of Object.entries(TEMPLATES)) {
    const sch = JSON.parse(JSON.stringify(t.schema || t));
    if (!sch || !sch.vars) continue;
    const bad = validateSchema(sch).warnings.filter((w) => w.msg.includes('알 수 없는 키'));
    deep(bad, [], name + ': ' + JSON.stringify(bad));
  }
});

// ── 전체 점검 1차 (v1.14.5) — 보조 왕복·턴 정산 ──
test('목록 자르기: 꼬리표(@기한·+값)는 살리고 본문만 자른다 / remove 부분 일치 / 가득 참 사유', () => {
  const def = { id: 'l', type: 'list', itemMaxLength: 20, maxItems: 2 };
  const notes = [];
  const r = engine.applyListOps(def, [], { add: ['북부 성채 보급 계약 매주 밀가루 열 포대 +12 @1530'] }, notes);
  eq(r.length, 1); assert.ok(r[0].length <= 20 && / \+12 @1530$/.test(r[0]), r[0]);
  eq(engine.applyListOps(def, [], { add: ['아주아주아주아주아주아주아주 긴 이름의 물건'] })[0].length, 20, '꼬리표 없으면 그냥 자른다');
  const r2 = engine.applyListOps(def, ['회복약 @452', '단검'], { remove: ['회복약'] });
  deep(r2, ['단검'], '완전일치가 안 되면 앞부분 일치 하나');
  const n3 = [];
  const r3 = engine.applyListOps(def, ['회복약 A', '회복약 B'], { remove: ['회복약'] }, n3);
  eq(r3.length, 2, '둘 이상 걸리면 안 뺀다'); assert.ok(n3[0].includes('여러 항목'), n3.join());
  const n4 = [];
  const r4 = engine.applyListOps(def, ['a', 'b'], { add: ['c'] }, n4);
  deep(r4, ['a', 'b']); assert.ok(n4[0].includes('가득 참'), n4.join());
});

test('거부 원장: 허용 밖·숫자 아님·선택지 밖·목록 통째 교체·text 잘림이 rejected로 돌아온다', () => {
  const s = fx();
  s.vars.push({ id: 'mood', type: 'enum', enum: ['좋음', '나쁨'], init: '좋음' }, { id: 'memo', type: 'text', init: '', maxLength: 5 }, { id: 'bag', type: 'list', init: [] });
  s.updater.allow.push({ id: 'mood' }, { id: 'memo' }, { id: 'bag' });
  const st = engine.sendPhase(s, engine.initState(s), {}).state;
  const out = engine.outputPhase(s, st, { ghost: 1, gold: 'abc', mood: '애매', memo: '열두글자짜리긴메모', bag: ['통째'] }, {});
  const why = Object.fromEntries(out.rejected.map((x) => [x.id, x.why]));
  assert.ok(/없는 변수/.test(why.ghost), JSON.stringify(why));
  assert.ok(/숫자 아님/.test(why.gold), JSON.stringify(why));
  assert.ok(/선택지 밖/.test(why.mood), JSON.stringify(why));
  assert.ok(/잘림/.test(why.memo) && out.state.vars.memo.length === 5, JSON.stringify(why));
  assert.ok(/연산만/.test(why.bag), JSON.stringify(why));
});

test('rng 갈래: 보드·의뢰·갈림길용 라벨이 따로 요청되고, 없으면 옛 줄기', () => {
  const s = fx();
  const st = engine.sendPhase(s, engine.initState(s), {}).state;
  const labels = [];
  engine.outputPhase(s, st, {}, {}, { rng: seededRng('c', 1, 'output'), rngSub: (l) => { labels.push(l); return seededRng('c', 1, 'output:' + l); } });
  assert.ok(!labels.includes('board'), '보드가 없는 봇은 안 부른다');
  const r = engine.outputPhase(s, st, {}, {}, { rng: seededRng('c', 1, 'output') });
  assert.ok(r.state, 'rngSub 없이도 돈다');
});

test('보조 갈림길 깃발은 걸릴 때까지 산다: 빈 응답이면 liveAsk 유지, 걸리면 소비', () => {
  const choice = require('../core/choice');
  const s = { ...fx(), liveChoices: { label: '선택', tags: [{ id: 'A' }, { id: 'B' }], count: [2, 2] } };
  const st = engine.initState(s); st.meta.liveAsk = true;
  const r0 = choice.applyLive(s, st, null, seededRng('c', 1, 'x'));
  eq(r0.posted, 0); eq(st.meta.liveAsk, true, '빈 응답엔 깃발 유지');
  const r1 = choice.applyLive(s, st, [{ label: '가', tag: 'A' }, { label: '나', tag: 'B' }], seededRng('c', 1, 'x'));
  assert.ok(r1.posted === 2 && st.meta.liveAsk === false, JSON.stringify(r1));
});

test('하루 닫기 대리 정산: 판정·전달문·쿨다운 기록이 버튼 경로와 같다', () => {
  const s = fx();
  s.vars.push({ id: 'hp', type: 'int', init: 10, min: 0, max: 99 });
  s.checks = [{ id: 'sleep', label: '수면', roll: '10', grades: [{ label: '푹', effects: [{ set: 'hp', expr: 'hp + 5' }], inject: '[잘 잤다]' }] }];
  s.actions.push({ id: 'end_day', label: '🌙', mode: 'oneshot', dayClose: true, cooldown: 2, check: 'sleep', inject: '[하루 끝]', effects: [] });
  const st = engine.sendPhase(s, engine.initState(s), {}).state;
  const out = engine.outputPhase(s, st, {}, {}, { dayPassed: true });
  eq(out.state.vars.hp, 15, '판정 등급 효과 반영');
  assert.ok(out.state.meta.pendingNotifies.some((n) => n.includes('[하루 끝]')) && out.state.meta.pendingNotifies.some((n) => n.includes('[잘 잤다]')), JSON.stringify(out.state.meta.pendingNotifies));
  eq(typeof out.state.meta.actionLastUsed.end_day, 'number', '쿨다운 기록');
  eq(out.dayClosed, true);
});

test('예약한 갈림길 선택이 그새 잠기면 무효 (본문 일치 경로와 같은 기준)', () => {
  const s = fx();
  s.rules.events.push({ id: 'fork', when: 'gold >= 0', once: true, choices: [
    { label: '산다', when: 'gold >= 100', effects: [{ set: 'gold', expr: 'gold - 100' }] },
    { label: '외면', effects: [] },
  ] });
  let st = engine.initState(s); st.vars.gold = 150;
  st = engine.outputPhase(s, engine.sendPhase(s, st, {}).state, {}, {}).state;
  assert.ok(st.meta.pendingChoice && st.meta.pendingChoice.id === 'fork', '갈림길이 걸림');
  st.meta.pendingChoicePick = 0; st.vars.gold = 0; // 예약 뒤 조건 변수가 바뀜
  const send = engine.sendPhase(s, st, {});
  eq(send.state.vars.gold, 0, '잠긴 선택지 효과가 집행되지 않는다');
  assert.ok(send.promptBlock.includes('잠겨 무효'), send.promptBlock);
});

test('검증: 조건 이벤트 cooldown은 안 읽는 키로 따로 알림 / 랜덤 표 cooldown 타입 / allow 중복 id', () => {
  const s = fx();
  s.rules.events.push({ id: 'cd', when: 'gold > 1', effects: [], cooldown: 3 });
  const r = validateSchema(s);
  assert.ok(r.warnings.some((w) => w.path.includes('events') && w.msg.includes('쿨다운이 없습니다')), JSON.stringify(r.warnings));
  assert.ok(!r.warnings.some((w) => w.msg.includes("알 수 없는 키 'cooldown'")), '일반 경고로 겹치지 않는다');
  const s2 = fx();
  s2.rules.randomEvents = { chancePerTurn: 0.1, table: [{ id: 'r', effects: [], cooldown: '3일' }] };
  assert.ok(validateSchema(s2).errors.some((e) => e.path.includes('cooldown')), 'cooldown 문자열은 오류');
  const s3 = fx();
  s3.updater.allow.push({ ...s3.updater.allow[0] });
  assert.ok(validateSchema(s3).errors.some((e) => e.msg.includes('두 번')), 'allow 중복');
});

test('판정 등급 효과의 front·gauge·expire 식도 roll/total을 읽는다 (overlay)', () => {
  const s = fx();
  s.vars.push({ id: 'hp', type: 'int', init: 10, min: 0, max: 99 }, { id: 'todo', type: 'list', init: ['a @1', 'b @100'] });
  s.rules.onTurn = s.rules.onTurn || [];
  s.checks = [{ id: 'c', label: '판정', roll: '10', grades: [{ label: 'g', effects: [
    { list: 'todo', expire: 'total' },  // total(=10)보다 작은 기한 항목이 빠져야 한다
    { set: 'hp', expr: 'hp + total' },
  ] }] }];
  const st = engine.initState(s);
  const log = [];
  engine.rollCheck(s, st, s.checks[0], seededRng('c', 1, 'x'), log);
  eq(st.vars.hp, 20, 'set은 전부터 됐다');
  deep(st.vars.todo, ['b @100'], 'expire 식이 total을 읽어 @1을 만료시킨다 (전엔 예외로 무시)');
});

// ── 전체 점검 2차 (v1.14.6) — 프롬프트가 연 집합·시간 고정표 글 ──
test('소급 적용은 프롬프트가 연 집합(meta.auxOpen)을 쓴다 — 감지 해제로 열린 변수가 지연 적용에서도 산다', () => {
  const s = fx();
  s.vars.push({ id: 'aff', type: 'int', init: 0, min: 0, max: 100, label: '리아나 호감' });
  s.updater.allow.push({ id: 'aff', maxDelta: 10, mentions: ['리아나'] });
  const st = engine.sendPhase(s, engine.initState(s), {}).state;
  st.meta.wordUnlock = { aff: true }; // 지난 턴 감지 신고로 이번 전송 한 번 열림
  const out = engine.outputPhase(s, st, {}, {}, { seenText: '리아나는 없다' });
  assert.ok(Array.isArray(out.state.meta.auxOpen) && out.state.meta.auxOpen.includes('aff'), JSON.stringify(out.state.meta.auxOpen));
  // 지연 경로: outputPhase가 wordUnlock을 이미 지웠고 글에도 이름이 없다 — 전엔 여기서 조용히 폐기됐다
  const late = engine.applyChangesToState(s, out.state, { aff: 3 }, {}, '리아나는 없다');
  eq(late.state.vars.aff, 3, '프롬프트가 연 집합으로 적용');
  // 집합 밖은 여전히 거부
  const late2 = engine.applyChangesToState(s, out.state, { ghost: 1 }, {}, null);
  assert.ok(late2.rejected.some((x) => x.id === 'ghost'));
});

test('낱말 시간 고정표는 pinText로 판정한다 (seenText가 없는 루아·off 모드)', () => {
  const s = fx();
  s.time = { start: '2026-01-01 09:00', advance: 'explicit', expose: ['date', 'clock'], format: { date: 'YYYY-MM-DD', clock: 'HH:mm' }, pins: [{ label: '수업', mentions: ['수업'], min: 50 }] }; // 픽스처의 season 변수와 노출 이름이 겹치지 않게
  s.vars.push({ id: 'skip_min', type: 'int', init: 0, min: 0, max: 1440, label: '진행(분)' }, { id: 'skip_day', type: 'int', init: 0, min: 0, max: 365, label: '진행(일)' });
  const v = validateSchema(s); eq(v.ok, true, JSON.stringify(v.errors));
  const st = engine.sendPhase(s, engine.initState(s), {}).state;
  const out = engine.outputPhase(s, st, {}, {}, { seenText: null, pinText: '오전 수업이 끝났다' });
  assert.ok(out.changeLog.some((c) => c.id === '시간 고정' && String(c.to).includes('수업')), JSON.stringify(out.changeLog));
});

// ── 전체 점검 3차 (v1.14.7) — 저장·복원 ──
test('reconcileState: 타입이 바뀐 옛 값은 coerce, 못 고치면 시작값, 범위 밖은 클램프', () => {
  const s = fx();
  s.vars.push({ id: 'rank', type: 'int', init: 1, min: 0, max: 5 }, { id: 'mood', type: 'enum', enum: ['좋음', '나쁨'], init: '좋음' }, { id: 'bag', type: 'list', init: [] });
  const st = engine.initState(s);
  st.vars.rank = '평범'; st.vars.mood = '애매'; st.vars.bag = 'a,b'; st.vars.gold = 99999;
  const r = engine.reconcileState(s, st);
  eq(r.vars.rank, 0, '문자열 → 숫자 실패 → 0(min)으로 클램프');
  eq(r.vars.mood, '좋음', '선택지 밖 → 시작값');
  deep(r.vars.bag, ['a', 'b'], '문자열 → 목록');
  assert.ok(typeof r.vars.gold === 'number', 'gold는 숫자 유지');
  // 맞는 값은 그대로
  const st2 = engine.initState(s); st2.vars.rank = 3;
  eq(engine.reconcileState(s, st2).vars.rank, 3);
});

test('체크포인트 칸 이름 __proto__·constructor·prototype은 거부', () => {
  const cp = require('../core/checkpoint');
  for (const bad of ['__proto__', 'constructor', 'prototype']) assert.ok(!cp.SLOT_RE.test(bad), bad);
  assert.ok(cp.SLOT_RE.test('main') && cp.SLOT_RE.test('_a1'));
});

test('세션: 첫 전송 전 슬롯(boot) — char 메시지가 없어도 저장·복원된다, out이 생기면 out이 이긴다', async () => {
  const s = fx();
  const backend = new MapBackend();
  const a = new SimSession(s, backend, { chatId: 'c1' });
  await a.init(-1);
  a.current.vars.gold = 777;
  await a.store.save('boot', 0, a.current);
  const b = new SimSession(s, backend, { chatId: 'c1' });
  await b.init(-1);
  eq(b.current.vars.gold, 777, 'boot 슬롯에서 복원');
  await b.onSend(0, '');
  await b.onOutput(1, null);
  const c = new SimSession(s, backend, { chatId: 'c1' });
  await c.init(1);
  eq(c.current.meta.turn, b.current.meta.turn, 'out:1이 있으면 그걸로');
});

test('세션: 미러 복원이 예약 키를 살리고 setup.ai 봇은 최초설정이 지난 것으로 본다', () => {
  const s = fx();
  s.setup = { ...(s.setup || {}), ai: { enabled: true, vars: ['gold'] } };
  s.time = { start: '2026-01-01 09:00', advance: 'explicit', expose: ['date', 'clock'] };
  s.vars.push({ id: 'skip_min', type: 'int', init: 0, min: 0, max: 1440 }, { id: 'skip_day', type: 'int', init: 0, min: 0, max: 365 });
  const v = validateSchema(s); eq(v.ok, true, JSON.stringify(v.errors));
  const ses = new SimSession(s, new MapBackend(), { chatId: 'c2' });
  const n = ses.restoreFromMirror({ '$gold': '42', '$time_epoch': '123456' });
  assert.ok(n >= 2, String(n));
  eq(ses.current.vars.gold, 42);
  eq(ses.current.vars.time_epoch, 123456, '예약 키 복원');
  eq(ses.current.meta.setupDone, true, '최초설정 지남');
  eq(engine.isSetupPending(s, ses.current), false);
});

test('세션: 세이브 가져오기(같은 채팅)는 먼저 쓰고 파일에 없는 것만 지운다', async () => {
  const s = fx();
  const backend = new MapBackend();
  const a = new SimSession(s, backend, { chatId: 'c3' });
  await a.init(-1); await a.onSend(0, ''); await a.onOutput(1, null); await a.onSend(2, ''); await a.onOutput(3, null);
  const data = await a.exportData(3);
  delete data.snapshots['out:3']; // 파일에서 한 턴을 지웠다
  const r = await a.importData(data, 3);
  eq(r.sameChat, true);
  eq(await a.store.load('out', 3), null, '파일에 없는 스냅샷은 지워진다');
  assert.ok(await a.store.load('out', 1), '파일에 있는 것은 남는다');
});

test('reconcileState: fight 판정을 뺀 스키마에선 열린 교전을 닫는다', () => {
  const fight = require('../core/fight');
  const s = fx();
  const st = engine.initState(s);
  st.vars[fight.FIGHT_KEYS.max] = 30; st.vars[fight.FIGHT_KEYS.gauge] = 5; st.vars[fight.FIGHT_KEYS.check] = 'gone';
  assert.ok(fight.fightActive(st.vars));
  const r = engine.reconcileState(s, st);
  eq(fight.fightActive(r.vars), false);
});

// ── 전체 점검 4차 (v1.14.8) — 렌더 ──
test('scopeCss: 문장형 at-rule은 그대로, 다음 규칙은 스코프, :root는 상자, 템플릿 접두 아래 .sim-status', () => {
  const r1 = scopeCss('@import url(x.css); *{margin:0} :root{--a:1}');
  assert.ok(r1.includes('@import url(x.css);') && r1.includes('.sim-status *{margin:0}') && r1.includes('.sim-status{--a:1}'), r1);
  const r2 = scopeCss('.sim-status{background:#000} .box{color:red}', '.sim-status .sim-tpl-A');
  assert.ok(r2.includes('.sim-status .sim-tpl-A{background:#000}') && r2.includes('.sim-status .sim-tpl-A .box{color:red}'), r2);
});

test('게임 패널 템플릿은 값을 전부 이스케이프한다 (플러그인 iframe엔 새니타이저가 없다)', () => {
  const { renderPanelTemplate } = require('../core/render');
  const s = fx();
  s.vars.push({ id: 'note', type: 'text', init: '' });
  const st = engine.initState(s);
  st.vars.note = '<img src=x onerror=alert(1)> "q" \'s\'';
  const html = renderPanelTemplate(s, st, "<p title='{note}'>{note}</p>");
  assert.ok(!html.includes('<img'), html);
  assert.ok(html.includes('&lt;img') && html.includes('&#39;s&#39;') && html.includes('&quot;q&quot;'), html);
});

test('하이라이트 카드: 목록 다중집합 차 — 같은 물건 둘째 개도 카드에 선다 / 로그 집계는 constructor 항목도', () => {
  const s = fx();
  s.vars.push({ id: 'bag', label: '가방', type: 'list', init: [] });
  const st = engine.initState(s);
  st.vars.bag = ['포션', '포션'];
  const html = renderStatusHtml(s, st, [{ id: 'bag', from: ['포션'], to: ['포션', '포션'], source: 'llm' }, { id: 'bag', from: [], to: ['constructor'], source: 'llm' }], null, { includeStyle: false });
  assert.ok(html.includes('+포션'), html);
  assert.ok(html.includes('constructor'), html);
});

test('그룹 모드: 파생 하나의 런타임 오류가 상태창 전체를 비우지 않는다', () => {
  const s = fx();
  s.vars.push({ id: 'mood', type: 'enum', enum: ['a', 'b'], init: 'a' });
  s.derived.push({ id: 'bad', label: '나쁜 파생', expr: 'mood > 3' });
  s.statusUI.groups.push({ label: '시험', items: [{ var: 'bad' }, { var: 'gold' }] });
  const st = engine.initState(s);
  const html = renderStatusHtml(s, st, null, null, { includeStyle: false });
  assert.ok(html.includes('시험') && html.includes('?'), html.slice(0, 300));
});

test('검증: 변수 id가 uid·choices면 자리표시자 충돌 경고', () => {
  const s = fx();
  s.vars.push({ id: 'uid', type: 'int', init: 0 }, { id: 'choices', type: 'int', init: 0 });
  const r = validateSchema(s);
  assert.ok(r.warnings.some((w) => w.msg.includes("'uid'")) && r.warnings.some((w) => w.msg.includes("'choices'")), JSON.stringify(r.warnings));
});

// ── 전체 점검 5차 (v1.14.9) — 패치·가져오기 ──
test('패치: 미지원 섹션은 탭 안내, updater의 guide는 오류, JSON 대문자 펜스', () => {
  const patch = require('../core/patch');
  const p1 = patch.parsePatch('{"update":{"secrets":[{"id":"x"}]}}');
  assert.ok(!p1.ok && p1.errors.some((e) => e.includes('[비밀] 탭')), JSON.stringify(p1));
  const p2 = patch.parsePatch('{"update":{"updater":{"guide":"새 지침"},"vars":[{"id":"gold","max":500}]}}');
  assert.ok(!p2.ok && p2.errors.some((e) => e.includes('updater.guide')), JSON.stringify(p2));
  const p3 = patch.parsePatch('```JSON\n{"update":{"vars":[{"id":"gold","max":500}]}}\n```');
  assert.ok(p3.ok, JSON.stringify(p3));
});

test('패치: 기존 오류는 막지 않고 새 오류만 막는다 / 첫 랜덤 이벤트 가드는 빈 표·발동률 0에도 걸린다', () => {
  const patch = require('../core/patch');
  const s = fx();
  s.rules.randomEvents = { chancePerTurn: 0, table: [] }; // 편집기 normalize가 채워 두는 빈 표
  s.directives.push({ id: 'broken', when: 'ghost > 1', text: 'x' }); // 작업본에 원래 있던 오류
  const r1 = patch.applyPatch(s, { add: {}, update: { vars: [{ id: 'gold', max: 99999 }] }, remove: {} }, {});
  assert.ok(r1.ok && r1.schema.vars.find((v) => v.id === 'gold').max === 99999, JSON.stringify(r1.errors));
  assert.ok(r1.warnings.some((w) => w.includes('원래 있던 오류')), JSON.stringify(r1.warnings));
  const r2 = patch.applyPatch(s, { add: {}, update: { vars: [{ id: 'gold', type: 'enum' }] }, remove: {} }, {});
  assert.ok(!r2.ok, '새 오류는 막는다');
  const plan = patch.planPatch(s, { add: { randomEvents: [{ id: 'raid', weight: 1, effects: [] }] }, update: {}, remove: {} });
  assert.ok(plan.errors.some((e) => e.includes('발동률')), JSON.stringify(plan.errors));
});

test('달력: year가 있는 기념일은 그 해에만', () => {
  const s = fx();
  s.time = { start: '2026-05-10 09:00', advance: 'explicit', expose: ['date', 'clock'] };
  s.vars.push({ id: 'skip_min', type: 'int', init: 0, min: 0, max: 1440 }, { id: 'skip_day', type: 'int', init: 0, min: 0, max: 365 });
  s.calendar = { marks: [{ label: '한 번뿐', year: 2026, month: 5, dom: 14 }, { label: '매년', month: 5, dom: 20 }] };
  const v = validateSchema(s); eq(v.ok, true, JSON.stringify(v.errors));
  const cal = require('../core/calendar');
  const st = engine.initState(s);
  const now = cal.monthView(s, st, { year: 2026, month: 5 });
  const next = cal.monthView(s, st, { year: 2027, month: 5 });
  const has = (view, label) => view.cells.some((c) => c.marks.some((m) => m.label === label));
  assert.ok(has(now, '한 번뿐') && !has(next, '한 번뿐') && has(next, '매년'), JSON.stringify({ now: now.cells.filter((c) => c.marks.length) }));
});

// ── when (조건 잠금) — v1.14.3 ──
function whenFx() {
  return {
    simcore: '0.1', meta: { name: '조건잠금' },
    vars: [
      { id: 'pregnant', label: '임신', type: 'bool', init: false },
      { id: 'progress', label: '진행도', type: 'int', init: 0, min: 0, max: 100 },
      { id: 'scene', label: '장면', type: 'enum', enum: ['일상', '협상'], init: '일상' },
      { id: 'offer', label: '제안가', type: 'int', init: 0, min: 0 },
    ],
    updater: { allow: [
      { id: 'progress', maxDelta: 20, when: 'pregnant' },
      { id: 'offer', maxDelta: 100, when: "scene == '협상'" },
    ] },
    statusUI: { mode: 'auto', groups: [] },
  };
}

test('when: 검증 — 조건식 통과, 없는 변수·rand·비문자열은 오류', () => {
  const s = whenFx();
  eq(validateSchema(s).ok, true, JSON.stringify(validateSchema(s).errors));
  s.updater.allow[0].when = 'ghost > 1';
  assert.ok(validateSchema(s).errors.some((e) => e.path === '$.updater.allow[0].when' && e.msg.includes('ghost')));
  s.updater.allow[0].when = 'rand(1,2) > 1';
  assert.ok(validateSchema(s).errors.some((e) => e.path === '$.updater.allow[0].when' && e.msg.includes('rand')));
  s.updater.allow[0].when = 5;
  assert.ok(validateSchema(s).errors.some((e) => e.path === '$.updater.allow[0].when'));
});

test('when: 조건이 거짓이면 프롬프트에서 빠지고 적용도 거부, 참이면 둘 다 열림', () => {
  const s = whenFx();
  const st = engine.initState(s);
  const closedPrompt = engine.buildAuxPrompt(s, engine.sendPhase(s, st, {}).state, '서사', null);
  assert.ok(!closedPrompt.includes('- progress'), '닫힌 변수는 계약표에 없음');
  assert.ok(!closedPrompt.includes('- offer'), '다른 닫힌 변수도 없음');
  const out = engine.outputPhase(s, engine.sendPhase(s, st, {}).state, { progress: 20, offer: 50 }, {});
  eq(out.state.vars.progress, 0, '닫힌 변수는 안 움직임');
  eq(out.state.vars.offer, 0, '닫힌 변수는 안 움직임');
  st.vars.pregnant = true;
  st.vars.scene = '협상';
  const openPrompt = engine.buildAuxPrompt(s, engine.sendPhase(s, st, {}).state, '서사', null);
  assert.ok(openPrompt.includes('- progress'), '열린 변수는 계약표에 실림');
  assert.ok(openPrompt.includes('- offer'), 'enum 비교 조건도 열림');
  const out2 = engine.outputPhase(s, engine.sendPhase(s, st, {}).state, { progress: 20, offer: 50 }, {});
  eq(out2.state.vars.progress, 20, '열린 턴엔 적용');
  eq(out2.state.vars.offer, 50, '열린 턴엔 적용');
});

test('when: 브리지 템플릿(allowAll)은 전부 싣고, 보조 예산은 열린 변수만 센다', () => {
  const s = whenFx();
  const st = engine.initState(s);
  const baked = engine.buildAuxPrompt(s, st, '{{narrative}}', null, null, { allowAll: true });
  assert.ok(baked.includes('- progress') && baked.includes('- offer'), '설치 시점 템플릿은 조건을 안 거른다');
  const closed = engine.auxOutputBudget(s, st, '서사');
  st.vars.pregnant = true; st.vars.scene = '협상';
  const open = engine.auxOutputBudget(s, st, '서사');
  assert.ok(open >= closed, '열리면 예산이 줄지 않는다');
});

test('whenArmed: 닫힌 턴에는 보조 프롬프트에서도 빠짐 (프롬프트=적용 동일 기준)', () => {
  const s = armFx();
  const st = engine.initState(s);
  const closed = engine.buildAuxPrompt(s, engine.sendPhase(s, st, {}).state, '서사', null);
  assert.ok(!closed.includes('- money'), '닫힌 턴엔 항목 제외');
  st.meta.armed.guard = true;
  s.updater.allow[0].whenArmed = ['pay', 'guard']; // 여럿 중 하나만 열려도 개방
  const open = engine.buildAuxPrompt(s, engine.sendPhase(s, st, {}).state, '서사', null);
  assert.ok(open.includes('- money'), '무장 턴엔 포함');
});

// ═══════════════════════ 3. 엔진: 전송 단계 ═══════════════════════
section('엔진: 전송 단계 (무장 액션)');

test('oneshot 액션: effects 결정 적용 + inject + 자동 해제', () => {
  const s = fx();
  let st = engine.initState(s);
  st.vars.turn = 3; // when: turn >= 2 통과
  st.meta.turn = 5;
  st.meta.armed.tax = true;
  const r = engine.sendPhase(s, st, {});
  eq(r.state.vars.gold, 1000 + Math.round(300 * 0.5)); // +150
  eq(r.state.vars.loyalty, 45);
  assert.ok(r.promptBlock.includes('특별 징세'));
  eq(r.state.meta.armed.tax, undefined, 'oneshot은 소비 후 해제');
  eq(r.state.meta.actionLastUsed.tax, 5, '쿨다운 기준 기록');
  deep(r.consumedActions, ['tax']);
});

test('hold 액션: 유지 + 매 전송 effects', () => {
  const s = fx();
  let st = engine.initState(s);
  st.meta.armed.patrol = true;
  let r = engine.sendPhase(s, st, {});
  eq(r.state.vars.gold, 980);
  eq(r.state.meta.armed.patrol, true, 'hold는 유지');
  r = engine.sendPhase(s, r.state, {});
  eq(r.state.vars.gold, 960, '두 번째 전송에도 적용');
});

test('when 미충족 액션은 무장돼 있어도 발동 안 함', () => {
  const s = fx();
  let st = engine.initState(s); // turn=1, when: turn>=2 실패
  st.meta.armed.tax = true;
  const r = engine.sendPhase(s, st, {});
  eq(r.state.vars.gold, 1000);
  deep(r.consumedActions, []);
});

test('쿨다운 중 재무장 차단', () => {
  const s = fx();
  let st = engine.initState(s);
  st.vars.turn = 3;
  st.meta.turn = 5;
  st.meta.actionLastUsed.tax = 4; // 1턴 전 사용, cooldown 3
  const r = engine.toggleAction(s, st, 'tax');
  eq(r.armed, false);
  assert.ok(r.blocked.includes('쿨다운'));
});

test('promptBlock에 상태·시스템 지침 포함', () => {
  const s = fx();
  const r = engine.sendPhase(s, engine.initState(s), {});
  assert.ok(r.promptBlock.includes('1개월차'));
  assert.ok(r.promptBlock.includes('자금 1,000G') === false, '템플릿은 원시값(1000)');
  assert.ok(r.promptBlock.includes('자금 1000G'));
  assert.ok(r.promptBlock.includes('상태창'), '시스템 지침 포함');
});

// ═══════════════════════ 4. 엔진: 응답 단계 ═══════════════════════
section('엔진: 응답 단계 (델타 캡·규칙·이벤트)');

test('델타 캡과 min clamp', () => {
  const s = fx();
  s.rules = {}; // 규칙 끄고 델타만 검증
  const st = engine.initState(s);
  const r = engine.outputPhase(s, st, { gold: -9999 }, {}, {});
  eq(r.state.vars.gold, 500, '캡 500 적용: 1000-500');
  const r2 = engine.outputPhase(s, r.state, { gold: -9999 }, {}, {});
  eq(r2.state.vars.gold, 0, 'min 0 clamp');
});

test('허용 밖 변수·enum 밖 값·비숫자 델타는 무시', () => {
  const s = fx();
  s.rules = {};
  const st = engine.initState(s);
  const r = engine.outputPhase(s, st, { turn: 99, season: '우기', gold: 'abc', famine: true }, {}, {});
  eq(r.state.vars.turn, 1, 'turn은 allow에 없음');
  eq(r.state.vars.season, '봄', 'enum 밖 값 거부');
  eq(r.state.vars.gold, 1000, '비숫자 델타 무시');
  eq(r.state.vars.famine, false, 'famine은 allow에 없음');
});

test('text 전체 재작성 + maxLength 캡', () => {
  const s = fx();
  s.rules = {};
  const st = engine.initState(s);
  const long = '아'.repeat(200);
  const r = engine.outputPhase(s, st, { situation: long }, {}, {});
  eq(r.state.vars.situation.length, 80);
});

test('enum 정상 교체', () => {
  const s = fx();
  s.rules = {};
  const st = engine.initState(s);
  const r = engine.outputPhase(s, st, { season: '여름' }, { season: '두 달이 지났다' }, {});
  eq(r.state.vars.season, '여름');
  eq(r.changeLog[0].reason, '두 달이 지났다');
});

test('onTurn 틱: 수지·소비 반영', () => {
  const s = fx();
  const st = engine.initState(s);
  // net_income = round(300*0.3) - 50*2 = 90-100 = -10 / food_need = 60
  const r = engine.outputPhase(s, st, {}, {}, {});
  eq(r.state.vars.turn, 2);
  eq(r.state.vars.gold, 990);
  eq(r.state.vars.food, 440);
});

test('기근 이벤트 체인: 발동→통지→해제', () => {
  const s = fx();
  let st = engine.initState(s);
  st.vars.food = 30; // 소비 60 → 0 이하로
  let r = engine.outputPhase(s, st, {}, {}, {});
  eq(r.state.vars.famine, true);
  eq(r.state.vars.loyalty, 40);
  assert.ok(r.firedEvents.includes('famine_start'));
  assert.ok(r.state.meta.pendingNotifies[0].includes('기근'));
  // 다음 전송에 통지 실림 + 큐 비워짐
  const send = engine.sendPhase(s, r.state, {});
  assert.ok(send.promptBlock.includes('[이벤트]'));
  deep(send.state.meta.pendingNotifies, []);
  // 식량 회복 → 기근 해제 (2회 출력: 첫 회는 여전히 부족)
  let st2 = engine.clone(send.state);
  st2.vars.food = 500;
  const r2 = engine.outputPhase(s, st2, {}, {}, {});
  eq(r2.state.vars.famine, false);
  assert.ok(r2.firedEvents.includes('famine_end'));
});

test('폭동 이벤트: 민심 바닥 시 발동, 회복 수치 적용', () => {
  const s = fx();
  let st = engine.initState(s);
  st.vars.loyalty = 5;
  const r = engine.outputPhase(s, st, {}, {}, {});
  eq(r.state.vars.loyalty, 25);
  eq(r.state.vars.military, 40);
});

test('랜덤 이벤트: 시드 결정적 + 쿨다운', () => {
  const s = fx();
  s.rules.onTurn = [];
  s.rules.events = [];
  s.rules.randomEvents.chancePerTurn = 1.0;
  const st = engine.initState(s);
  const rngA = () => seededRng('chatX', 7, 'output');
  const a = engine.outputPhase(s, st, {}, {}, { rng: rngA() });
  const b = engine.outputPhase(s, st, {}, {}, { rng: rngA() });
  deep(a.firedEvents, b.firedEvents, '같은 시드 = 같은 이벤트');
  deep(a.state.vars, b.state.vars, '같은 시드 = 같은 수치');
  assert.ok(a.firedEvents.length === 1);
  // 쿨다운: 방금 발동한 이벤트는 즉시 재발동 불가
  const fired = a.firedEvents[0];
  const c = engine.outputPhase(s, a.state, {}, {}, { rng: seededRng('chatX', 9, 'output') });
  if (c.firedEvents.length) {
    assert.notStrictEqual(c.firedEvents[0], fired, '쿨다운 중 동일 이벤트 재발동 금지');
  }
});

// ═══════════════════════ 4.5 최초 설정 (세션 0) ═══════════════════════
section('최초 설정 (프리셋 + AI 세팅)');

test('프리셋 적용: 값 덮어쓰기 + coerce', () => {
  const s = fx();
  let st = engine.initState(s);
  const r = engine.applyPreset(s, st, 'ruined');
  eq(r.applied, true);
  eq(r.state.vars.gold, 100);
  eq(r.state.vars.loyalty, 25);
  eq(r.state.vars.situation, '폐허 속 재건 시작');
  eq(engine.applyPreset(s, st, 'ghost').applied, false);
});

test('setupPhase: 절대값 적용, 틱 없음, 범위 clamp', () => {
  const s = fx();
  const st = engine.initState(s);
  const r = engine.setupPhase(s, st, { gold: 150, loyalty: 999, season: '가을', turn: 50 }, {});
  eq(r.state.vars.gold, 150, '절대값 (델타 아님)');
  eq(r.state.vars.loyalty, 100, 'max clamp');
  eq(r.state.vars.season, '가을');
  eq(r.state.vars.turn, 1, 'setup.ai.vars 밖 변수는 거부');
  eq(r.state.vars.food, 500, '언급 없는 변수는 init 유지 (틱 안 돎)');
  eq(r.state.meta.setupDone, true);
  eq(r.state.meta.turn, 0, '설정 턴은 턴 카운트 안 함');
});

test('isSetupPending: ai.enabled + turn 0 + 미완료일 때만', () => {
  const s = fx();
  let st = engine.initState(s);
  eq(engine.isSetupPending(s, st), true);
  const done = engine.setupPhase(s, st, {}, {});
  eq(engine.isSetupPending(s, done.state), false);
  const s2 = fx();
  s2.setup.ai.enabled = false;
  eq(engine.isSetupPending(s2, engine.initState(s2)), false);
});

test('설정 대기 중 promptBlock에 최초설정 지침 포함', () => {
  const s = fx();
  const r = engine.sendPhase(s, engine.initState(s), {});
  assert.ok(r.promptBlock.includes('최초 설정 진행 중'));
  const done = engine.setupPhase(s, r.state, {}, {});
  const r2 = engine.sendPhase(s, done.state, {});
  assert.ok(!r2.promptBlock.includes('최초 설정 진행 중'));
});

test('buildSetupPrompt: 절대값 명세 + 범위', () => {
  const s = fx();
  const p = engine.buildSetupPrompt(s, engine.initState(s), '몰락한 변경백이다.');
  assert.ok(p.includes('절대값'));
  assert.ok(p.includes('최대 100'), 'loyalty 범위');
  assert.ok(p.includes('"values"'));
  assert.ok(!p.includes('turn ('), 'setup.ai.vars 밖 변수는 명세에 없음');
});

test('세션: 설정 턴 → 일반 턴 전환 + 설정 리롤 멱등', async () => {
  const s = fx();
  s.rules.randomEvents.chancePerTurn = 0;
  const sess = new SimSession(s, new MapBackend(), { chatId: 'setup1' });
  await sess.init();
  const send0 = await sess.onSend(0);
  eq(await sess.isSetupTurn(1), true);
  const setup = await sess.onSetupOutput(1, '{"values":{"gold":150,"military":15},"reasons":{}}');
  eq(setup.state.vars.gold, 150);
  eq(setup.state.vars.turn, 1, '틱 없음');
  // 설정 리롤: 다른 값으로 다시 → 교체 (누적 아님)
  await sess.onSend(0);
  eq(await sess.isSetupTurn(1), true, '리롤 시 pre 스냅샷 복원으로 다시 설정 턴');
  const setup2 = await sess.onSetupOutput(1, '{"values":{"gold":5000},"reasons":{}}');
  eq(setup2.state.vars.gold, 5000);
  eq(setup2.state.vars.military, 50, '이전 설정값은 리셋 (init 기준 재적용)');
  // 다음 턴은 일반 경로
  await sess.onSend(2);
  eq(await sess.isSetupTurn(3), false);
  const t1 = await sess.onOutput(3, '{"changes":{"gold":-100},"reasons":{}}');
  eq(t1.state.vars.turn, 2, '이제 틱 돎');
});

test('resetAll: 스냅샷 삭제 + 초기 상태 + 설정 대기 부활', async () => {
  const s = fx();
  s.rules.randomEvents.chancePerTurn = 0;
  const backend = new MapBackend();
  const sess = new SimSession(s, backend, { chatId: 'reset1' });
  await sess.init();
  await sess.onSend(0);
  await sess.onSetupOutput(1, '{"values":{"gold":9000},"reasons":{}}');
  assert.ok(backend.keys().length > 0);
  await sess.resetAll();
  eq(backend.keys().length, 0);
  eq(sess.current.vars.gold, 1000);
  eq(engine.isSetupPending(s, sess.current), true);
});

test('setup 검증: 프리셋 오류 검출', () => {
  const s = fx();
  s.setup.presets.push({ id: 'bad', label: 'x', set: { ghost: 1, loyalty: '많이', season: '우기' } });
  const r = validateSchema(s);
  eq(r.ok, false);
  assert.ok(r.errors.some((e) => e.msg.includes('ghost')));
  assert.ok(r.errors.some((e) => e.msg.includes('loyalty')));
  assert.ok(r.errors.some((e) => e.msg.includes('우기')));
});

// ═══════════════════════ 4.7 목록(list) 타입 ═══════════════════════
section('목록(list) 타입 — 인벤토리');

const { TEMPLATES } = require('../core/templates');
const rpg = () => JSON.parse(JSON.stringify(TEMPLATES.rpg.schema));

test('expr: count/has가 목록을 다룸', () => {
  const env = (n) => ({ inventory: ['빵', '회복약', '회복약'], hp: 10 }[n]);
  eq(evaluate('count(inventory)', env), 3);
  eq(evaluate("has(inventory, '회복약')", env), 1);
  eq(evaluate("has(inventory, '검')", env), 0);
  eq(evaluate("count(inventory) > 2 and has(inventory, '빵')", env), 1);
});

test('coerce: 개수 캡·글자 캡·문자열 분해', () => {
  const def = { type: 'list', maxItems: 3, itemMaxLength: 4 };
  deep(engine.coerce(def, ['하나', '둘', '셋', '넷']), ['하나', '둘', '셋']);
  deep(engine.coerce(def, '가, 나 , 다'), ['가', '나', '다']);
  deep(engine.coerce(def, ['아주아주긴아이템']), ['아주아주']);
});

test('보조 모델 델타: add/remove 연산만 허용, 전체 교체 거부', () => {
  const s = rpg();
  s.rules = {};
  const st = engine.initState(s); // inventory: ['빵','물통']
  const r = engine.outputPhase(s, st, { inventory: { add: ['회복약', '지도'], remove: ['빵'] } }, {}, {});
  deep(r.state.vars.inventory, ['물통', '회복약', '지도']);
  const r2 = engine.outputPhase(s, r.state, { inventory: ['전부', '교체'] }, {}, {});
  deep(r2.state.vars.inventory, ['물통', '회복약', '지도'], '배열 직접 제시(전체 교체)는 무시');
});

test('중복 아이템: 같은 것 2개 소지, 하나만 제거', () => {
  const def = { type: 'list' };
  const a = engine.applyListOps(def, ['회복약'], { add: ['회복약'] });
  deep(a, ['회복약', '회복약']);
  const b = engine.applyListOps(def, a, { remove: ['회복약'] });
  deep(b, ['회복약']);
});

test('maxItems 초과 add는 잘림', () => {
  const s = rpg();
  s.rules = {};
  const st = engine.initState(s);
  st.vars.inventory = Array.from({ length: 14 }, (_, i) => '아이템' + i);
  const r = engine.outputPhase(s, st, { inventory: { add: ['A', 'B', 'C'] } }, {}, {});
  eq(r.state.vars.inventory.length, 15, 'maxItems 15 캡');
});

test('액션의 아이템 효과: 회복약 사용 (제거 + HP 회복)', () => {
  const s = rpg();
  let st = engine.initState(s);
  st.vars.inventory = ['회복약', '빵'];
  st.vars.hp = 30;
  st.meta.armed.potion = true;
  const r = engine.sendPhase(s, st, {});
  deep(r.state.vars.inventory, ['빵']);
  eq(r.state.vars.hp, 80, '30 + 50');
});

test("액션 when: has()로 소지 조건 — 없으면 무장 차단", () => {
  const s = rpg();
  const st = engine.initState(s); // 회복약 없음
  const r = engine.toggleAction(s, st, 'potion');
  eq(r.armed, false);
  st.vars.inventory.push('회복약');
  eq(engine.toggleAction(s, st, 'potion').armed, true);
});

test('상태창 렌더: 아이템 칩 + 빈 목록 + 변화 로그', () => {
  const s = rpg();
  const st = engine.initState(s);
  const html = renderStatusHtml(s, st, [
    { id: 'inventory', from: ['빵', '물통'], to: ['물통', '회복약'], source: 'llm', reason: '상점 구매' },
  ]);
  assert.ok(html.includes('sim-tag'));
  assert.ok(html.includes('빵'));
  assert.ok(html.includes('+회복약'));
  assert.ok(html.includes('-빵'));
  st.vars.inventory = [];
  assert.ok(renderStatusHtml(s, st).includes('비어 있음'));
});

test('검증: list 오류 검출 (init/수식 set/예약어)', () => {
  const s = rpg();
  s.vars.push({ id: 'bad', type: 'list', init: '문자열' });
  s.rules.onTurn = [{ set: 'inventory', expr: '1' }];
  s.vars.push({ id: 'count', type: 'int', init: 0 });
  const r = validateSchema(s);
  eq(r.ok, false);
  assert.ok(r.errors.some((e) => e.msg.includes('배열')));
  assert.ok(r.errors.some((e) => e.msg.includes('수식 set 불가')));
  assert.ok(r.errors.some((e) => e.msg.includes('예약어')));
});

test('세션 0 + 프리셋: 목록 절대값 설정', () => {
  const s = rpg();
  const st = engine.initState(s);
  const pr = engine.applyPreset(s, st, 'veteran');
  deep(pr.state.vars.inventory, ['회복약', '회복약', '낡은 지도']);
  const su = engine.setupPhase(s, st, { inventory: ['목검', '수통'] }, {});
  deep(su.state.vars.inventory, ['목검', '수통']);
});

test('레벨업 이벤트 체인 (RPG 템플릿)', () => {
  const s = rpg();
  s.rules.randomEvents.chancePerTurn = 0;
  let st = engine.initState(s);
  st.vars.hp = 40;
  const r = engine.outputPhase(s, st, { exp: 80, hp: -20 }, {}, {});
  // exp 80 → 80 < 100 미달 / 한 번 더
  const r2 = engine.outputPhase(s, r.state, { exp: 80 }, {}, {});
  eq(r2.state.vars.level, 2, '누적 160 >= 100 → 레벨업');
  eq(r2.state.vars.exp, 60);
  eq(r2.state.vars.hp, 120, '레벨업 시 최대 HP(80+40)로 회복');
  assert.ok(r2.state.meta.pendingNotifies.some((n) => n.includes('레벨 업')));
});

section('상태 지시문 (directives)');

test('조건 만족 시 매 턴 주입 + 자리표시자', () => {
  const s = fx();
  s.directives = [
    { id: 'cold', when: 'loyalty < 30', text: '민심이 흉흉하다 (현재 {loyalty}). 백성들이 차갑게 대한다.' },
    { id: 'ok', when: 'loyalty >= 30', text: '영지는 안정적이다.' },
  ];
  s.setup.ai.enabled = false;
  let st = engine.initState(s); // loyalty 50
  let r = engine.sendPhase(s, st, {});
  assert.ok(r.promptBlock.includes('안정적'));
  assert.ok(!r.promptBlock.includes('흉흉'));
  deep(r.activeDirectives, ['ok']);
  st.vars.loyalty = 10;
  r = engine.sendPhase(s, st, {});
  assert.ok(r.promptBlock.includes('흉흉하다 (현재 10)'));
  assert.ok(!r.promptBlock.includes('안정적'));
});

test('세션 0 중에는 지시문 미주입', () => {
  const s = fx();
  s.directives = [{ id: 'always', when: 'true', text: '항상 나오는 지시문' }];
  const r = engine.sendPhase(s, engine.initState(s), {}); // setup pending
  assert.ok(!r.promptBlock.includes('항상 나오는 지시문'));
  const done = engine.setupPhase(s, engine.initState(s), {}, {});
  const r2 = engine.sendPhase(s, done.state, {});
  assert.ok(r2.promptBlock.includes('항상 나오는 지시문'));
});

test('지시문 검증: 미지 변수/rand/빈 내용', () => {
  const s = fx();
  s.directives = [
    { id: 'a', when: 'ghost > 1', text: 'x' },
    { id: 'b', when: 'rand(1,2) > 1', text: 'x' },
    { id: 'a', when: 'true', text: '' },
  ];
  const r = validateSchema(s);
  eq(r.ok, false);
  assert.ok(r.errors.some((e) => e.msg.includes('ghost')));
  assert.ok(r.errors.some((e) => e.msg.includes('rand')));
  assert.ok(r.errors.some((e) => e.msg.includes('중복 지시문')));
  assert.ok(r.errors.some((e) => e.msg.includes('내용')));
});

test('RPG 템플릿 지시문: 중상 상태에서 발동', () => {
  const s = JSON.parse(JSON.stringify(TEMPLATES.rpg.schema));
  s.setup.ai.enabled = false;
  s.rules.randomEvents.chancePerTurn = 0;
  let st = engine.initState(s);
  st.vars.hp = 20; // max_hp 100의 25% 이하
  const r = engine.sendPhase(s, st, {});
  assert.ok(r.promptBlock.includes('심각한 부상'));
  assert.ok(r.promptBlock.includes('(HP 20/100)'));
});

section('증감 한도 (비대칭 캡)');

test('maxGain/maxLoss 비대칭 캡: +5천만 사태 방지', () => {
  const s = fx();
  s.rules = {};
  s.updater.allow = [{ id: 'gold', maxGain: 100, maxLoss: 1000 }];
  const st = engine.initState(s);
  const up = engine.outputPhase(s, st, { gold: 50000000 }, {}, {});
  eq(up.state.vars.gold, 1100, '고대 유적 +5천만 → +100만 적용');
  const down = engine.outputPhase(s, st, { gold: -50000 }, {}, {});
  eq(down.state.vars.gold, 0, '-5만 → -1000 캡 후 min 0 clamp');
});

test('maxDelta는 양방향 폴백으로 유지 (기존 카드 호환)', () => {
  const s = fx();
  s.rules = {};
  // 픽스처 gold: maxDelta 500
  const st = engine.initState(s);
  eq(engine.outputPhase(s, st, { gold: 9999 }, {}, {}).state.vars.gold, 1500);
  eq(engine.outputPhase(s, st, { gold: -9999 }, {}, {}).state.vars.gold, 500);
  // maxGain만 지정하면 증가는 그걸, 감소는 maxDelta를 따름
  s.updater.allow[0] = { id: 'gold', maxGain: 50, maxDelta: 500 };
  eq(engine.outputPhase(s, st, { gold: 9999 }, {}, {}).state.vars.gold, 1050);
  eq(engine.outputPhase(s, st, { gold: -9999 }, {}, {}).state.vars.gold, 500);
});

test('보조 모델 프롬프트에 비대칭 한도 명세', () => {
  const s = fx();
  s.updater.allow = [{ id: 'gold', maxGain: 100, maxLoss: 1000 }];
  const p = engine.buildAuxPrompt(s, engine.initState(s), '서사');
  assert.ok(p.includes('증가 최대 +100'));
  assert.ok(p.includes('감소 최대 -1000'));
});

test('검증: 음수 한도 거부', () => {
  const s = fx();
  s.updater.allow.push({ id: 'food', maxGain: -5 });
  const r = validateSchema(s);
  assert.ok(r.errors.some((e) => e.msg.includes('maxGain')));
});

section('봇 업데이트 호환 (reconcile)');

test('구버전 세이브에 새 변수 추가돼도 안 죽음', () => {
  const s = fx();
  s.setup.ai.enabled = false;
  // 구버전 세이브: hunger가 없던 시절의 스냅샷 흉내
  const oldState = engine.initState(s);
  s.vars.push({ id: 'hunger', label: '허기', type: 'int', init: 80, min: 0, max: 100 });
  s.rules.onTurn.push({ set: 'hunger', expr: 'hunger - 5' });
  s.directives = [{ id: 'starving', when: 'hunger <= 20', text: '매우 배가 고픈 상태다.' }];
  // 새 스키마로 구 세이브를 그대로 돌려도 동작해야 함
  const send = engine.sendPhase(s, oldState, {});
  eq(send.state.vars.hunger, 80, '새 변수는 init으로 채워짐');
  const out = engine.outputPhase(s, send.state, {}, {}, {});
  eq(out.state.vars.hunger, 75, '새 규칙도 즉시 동작');
});

test('스키마에서 사라진 변수는 보존·무시', () => {
  const s = fx();
  s.setup.ai.enabled = false;
  const oldState = engine.initState(s);
  oldState.vars.legacy_var = 42; // 옛 스키마의 잔재
  const r = engine.outputPhase(s, oldState, {}, {}, {});
  eq(r.state.vars.legacy_var, 42, '파괴적 삭제 금지');
});

test('세션 로드 시에도 reconcile 적용', async () => {
  const s = fx();
  s.rules.randomEvents.chancePerTurn = 0;
  const backend = new MapBackend();
  const sess = new SimSession(s, backend, { chatId: 'mig1' });
  await sess.init();
  await sess.onSend(0);
  await sess.onOutput(1, '{"changes":{},"reasons":{}}');
  // 봇 v2: 변수 추가된 스키마로 재로드
  const s2 = fx();
  s2.vars.push({ id: 'fame', label: '명성', type: 'int', init: 10 });
  const sess2 = new SimSession(s2, backend, { chatId: 'mig1' });
  await sess2.init(1);
  eq(sess2.current.vars.fame, 10);
  eq(sess2.current.vars.gold, 990, '기존 값은 유지 (1000 + 턴 수지 -10)');
});

test('buildAuxPrompt: 유저 입력 포함', () => {
  const s = fx();
  const p = engine.buildAuxPrompt(s, engine.initState(s), '영주는 고개를 끄덕였다.', '국고에서 500골드를 백성들에게 나눠준다');
  assert.ok(p.includes('[유저의 행동/발화]'));
  assert.ok(p.includes('500골드를 백성들에게'));
  const p2 = engine.buildAuxPrompt(s, engine.initState(s), '영주는 고개를 끄덕였다.');
  assert.ok(!p2.includes('[유저의 행동/발화]'), '유저 입력 없으면 섹션 생략');
});

section('템플릿');

test('모든 내장 템플릿이 검증 통과', () => {
  for (const [key, t] of Object.entries(TEMPLATES)) {
    const r = validateSchema(t.schema);
    deep(r.errors, [], `${key}: ${JSON.stringify(r.errors)}`);
  }
});

test('템플릿 프롬프트 렌더: 목록 join', () => {
  const s = rpg();
  const st = engine.initState(s);
  const send = engine.sendPhase(s, st, {});
  assert.ok(send.promptBlock.includes('소지품: 빵, 물통'));
});

// ═══════════════════════ 5. 보조 모델 인터페이스 ═══════════════════════
section('보조 모델 프롬프트/파싱');

test('buildAuxPrompt: 허용 변수 명세 포함', () => {
  const s = fx();
  const p = engine.buildAuxPrompt(s, engine.initState(s), '용병단을 고용했다.');
  assert.ok(p.includes('gold'));
  assert.ok(p.includes('증가 최대 +500'));
  assert.ok(p.includes('봄 | 여름'));
  assert.ok(p.includes('용병단'));
  assert.ok(p.includes('"changes"'));
});

test('parseAuxResponse: 정상/코드펜스/잡담/쓰레기', () => {
  deep(engine.parseAuxResponse('{"changes":{"gold":-100},"reasons":{}}').changes, { gold: -100 });
  deep(engine.parseAuxResponse('결과입니다:\n```json\n{"changes":{"gold":-100},"reasons":{}}\n```').changes, { gold: -100 });
  eq(engine.parseAuxResponse('모르겠어요'), null);
  eq(engine.parseAuxResponse(null), null);
});

// ═══════════════════════ 6. 세션: 모의 파이프라인 + 리롤 ═══════════════════════
section('세션: 모의 리스 파이프라인');

// 모의 채팅: 메시지 배열 흉내. 유저 msg 인덱스 = 짝수, char = 홀수 (greeting 없는 단순화)
async function playTurn(session, chatLen, auxText) {
  const send = await session.onSend(chatLen);          // 유저 메시지 인덱스
  const out = await session.onOutput(chatLen + 1, auxText); // char 메시지 인덱스
  return { send, out };
}

test('3턴 진행 + 상태 연속성', async () => {
  const s = fx();
  s.rules.randomEvents.chancePerTurn = 0; // 랜덤 제외
  const sess = new SimSession(s, new MapBackend(), { chatId: 'c1' });
  await sess.init();
  const t1 = await playTurn(sess, 0, '{"changes":{"gold":-100},"reasons":{"gold":"용병 고용"}}');
  eq(t1.out.state.vars.gold, 1000 - 100 - 10); // 델타 후 onTurn(-10)
  const t2 = await playTurn(sess, 2, '{"changes":{},"reasons":{}}');
  eq(t2.out.state.vars.gold, 890 - 10);
  eq(t2.out.state.vars.turn, 3);
});

test('리롤 멱등성: 같은 인덱스 재실행 시 이중 적용 없음', async () => {
  const s = fx();
  s.rules.randomEvents.chancePerTurn = 0;
  const sess = new SimSession(s, new MapBackend(), { chatId: 'c2' });
  await sess.init();
  await playTurn(sess, 0, '{"changes":{"gold":-100},"reasons":{}}');
  const gold1 = sess.current.vars.gold;
  // 리롤: 같은 인덱스로 send/output 재실행 (보조 모델이 같은 델타 반환 가정)
  const re = await playTurn(sess, 0, '{"changes":{"gold":-100},"reasons":{}}');
  eq(re.out.state.vars.gold, gold1, '리롤해도 같은 결과 (이중 적용 없음)');
  // 보조 모델이 다른 델타를 내면: base가 같으므로 "교체"지 "누적"이 아님
  const re2 = await playTurn(sess, 0, '{"changes":{"gold":-300},"reasons":{}}');
  eq(re2.out.state.vars.gold, 1000 - 300 - 10, '베이스 기준 재계산');
});

test('리롤 시 무장 액션도 멱등 (pre 스냅샷 복원)', async () => {
  const s = fx();
  s.rules.randomEvents.chancePerTurn = 0;
  const sess = new SimSession(s, new MapBackend(), { chatId: 'c3' });
  await sess.init();
  await playTurn(sess, 0, '{"changes":{},"reasons":{}}'); // turn=2가 됨
  sess.toggle('tax'); // 무장
  const t2 = await playTurn(sess, 2, '{"changes":{},"reasons":{}}');
  const goldAfter = t2.out.state.vars.gold;
  assert.ok(t2.send.consumedActions.includes('tax'));
  // 리롤: pre 스냅샷에 무장 상태가 있으므로 다시 발동되지만 이중 적용은 아님
  const re = await playTurn(sess, 2, '{"changes":{},"reasons":{}}');
  eq(re.out.state.vars.gold, goldAfter, '징세 효과가 정확히 1회분');
  assert.ok(re.send.consumedActions.includes('tax'), '리롤에서도 같은 액션 재현');
});

test('리롤 안정 랜덤: 같은 턴 리롤 = 같은 이벤트', async () => {
  const s = fx();
  s.rules.randomEvents.chancePerTurn = 1.0;
  const sess = new SimSession(s, new MapBackend(), { chatId: 'c4' });
  await sess.init();
  const a = await playTurn(sess, 0, '{"changes":{},"reasons":{}}');
  const b = await playTurn(sess, 0, '{"changes":{},"reasons":{}}'); // 리롤
  deep(a.out.firedEvents, b.out.firedEvents);
  deep(a.out.state.vars, b.out.state.vars);
});

test('메시지 삭제 복구: 과거 인덱스로 돌아가면 그 시점 상태', async () => {
  const s = fx();
  s.rules.randomEvents.chancePerTurn = 0;
  const sess = new SimSession(s, new MapBackend(), { chatId: 'c5' });
  await sess.init();
  await playTurn(sess, 0, '{"changes":{"gold":-100},"reasons":{}}');
  const goldT1 = sess.current.vars.gold;
  await playTurn(sess, 2, '{"changes":{"gold":-200},"reasons":{}}');
  assert.notStrictEqual(sess.current.vars.gold, goldT1);
  // 유저가 턴2 메시지 2개 삭제 → 다음 전송이 다시 인덱스 2로
  const re = await playTurn(sess, 2, '{"changes":{},"reasons":{}}');
  eq(re.send.state.vars.gold, goldT1, '턴1 종료 시점에서 재개');
});

test('채팅 재로드: 스냅샷에서 current 복원', async () => {
  const s = fx();
  s.rules.randomEvents.chancePerTurn = 0;
  const backend = new MapBackend();
  const sess = new SimSession(s, backend, { chatId: 'c6' });
  await sess.init();
  await playTurn(sess, 0, '{"changes":{"gold":-100},"reasons":{}}');
  const snapshotGold = sess.current.vars.gold;
  // 앱 재시작 흉내: 새 세션, 같은 backend
  const sess2 = new SimSession(s, backend, { chatId: 'c6' });
  await sess2.init(1); // 마지막 char 메시지 인덱스
  eq(sess2.current.vars.gold, snapshotGold);
});

// ═══════════════════════ 7. 렌더 ═══════════════════════
section('상태창 렌더');

test('auto 모드: 라벨·게이지·뱃지·포맷', () => {
  const s = fx();
  const st = engine.initState(s);
  const html = renderStatusHtml(s, st, null, [
    { id: 'tax', label: '특별 징세', armed: false, disabled: true, reason: '조건 미충족' },
    { id: 'patrol', label: '순찰 강화', armed: true },
  ]);
  assert.ok(html.includes('자금'));
  assert.ok(html.includes('1,000G'), '표시용 포맷 적용');
  assert.ok(html.includes('sim-bar-fill'));
  assert.ok(html.includes('#27ae60'), '민심 50 → 녹색');
  // v0.38 동작: 상태창 속 액션은 표시 전용 (리스가 메시지 내 클릭 target을 안 넘겨줌)
  assert.ok(html.includes('sim-action'), '액션 표시');
  assert.ok(!html.includes('x-sim-action'), '메시지 내 클릭 속성 제거됨 (표시 전용)');
  assert.ok(html.includes('sim-disabled'), '조건 미충족 표시');
  assert.ok(html.includes('sim-armed'), 'hold 무장 표시');
  assert.ok(html.includes('평온함'));
});

test('변화 로그 렌더', () => {
  const s = fx();
  const st = engine.initState(s);
  const html = renderStatusHtml(s, st, [
    { id: 'gold', from: 1000, to: 880, source: 'llm', reason: '용병단 고용' },
    { id: 'turn', from: 1, to: 2, source: 'onTurn' }, // onTurn은 로그 미표시
  ]);
  assert.ok(html.includes('용병단 고용'));
  assert.ok(html.includes('-120'));
  assert.ok(!html.includes('경과 +1'), '정기 틱은 로그에서 제외');
});

test('XSS 이스케이프', () => {
  const s = fx();
  const st = engine.initState(s);
  st.vars.situation = '<script>alert(1)</script>';
  const html = renderStatusHtml(s, st);
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
});

test('그룹 표시 모드: 숨김(내부용)·접힘', () => {
  const s = fx();
  s.vars.push({ id: 'danger', label: '위험도', type: 'int', init: 3 });
  s.statusUI.groups.push({ label: '내부', visibility: 'hidden', items: [{ var: 'danger' }] });
  s.statusUI.groups.push({ label: '세부', visibility: 'collapsed', items: [{ var: 'military' }] });
  const st = engine.initState(s);
  const html = renderStatusHtml(s, st);
  assert.ok(!html.includes('위험도'), '숨김 그룹은 채팅 상태창에 없음');
  assert.ok(html.includes('<details class="sim-group"><summary'), '접힘 그룹은 details');
  assert.ok(html.includes('세부'));
  // 숨김이어도 규칙·프롬프트에서는 살아있음
  s.rules.events.push({ id: 'danger_up', when: 'danger >= 3', effects: [{ set: 'danger', expr: 'danger + 1' }] });
  const r = engine.outputPhase(s, st, {}, {}, {});
  eq(r.state.vars.danger, 4);
  const v = validateSchema(s);
  deep(v.errors, []);
  s.statusUI.groups[3].visibility = '이상한값';
  assert.ok(!validateSchema(s).ok);
});

test('조건부 표시(showWhen): 항목·그룹 등장/퇴장', () => {
  const s = fx();
  s.vars.push({ id: 'curse', label: '저주', type: 'int', init: 0, min: 0 });
  s.statusUI.groups.push({
    label: '재난', showWhen: 'famine or curse > 0',
    items: [
      { var: 'famine', showWhen: 'famine' },
      { var: 'curse', showWhen: 'curse > 0', bar: { max: 10 } },
    ],
  });
  const st = engine.initState(s);
  let html = renderStatusHtml(s, st);
  assert.ok(!html.includes('재난'), '평시엔 그룹 자체가 없음');
  st.vars.curse = 3;
  html = renderStatusHtml(s, st);
  assert.ok(html.includes('재난'), '저주 걸리면 그룹 등장');
  assert.ok(html.includes('저주'));
  assert.ok(!html.includes('기근'), '기근 항목은 아직 조건 미달로 숨김');
  st.vars.famine = true;
  html = renderStatusHtml(s, st);
  assert.ok(html.includes('기근'));
  // 검증: 미지 변수 showWhen
  s.statusUI.groups[3].showWhen = 'ghost > 1';
  assert.ok(!validateSchema(s).ok);
});

test('상태창 조건을 when으로 적으면 알려 준다 (v1.58.1)', () => {
  // 다른 곳의 조건은 다 when이라 헷갈린다. 읽지 않으니 조용히 늘 보였다 — 아틀리에의 '세금 체납 0'
  const lines = (s) => validateSchema(s).warnings.filter((w) => /showWhen에 적습니다/.test(w.msg)).map((w) => w.path);
  const s = fx();
  deep(lines(s), []);
  s.statusUI.groups[0].when = 'famine';
  s.statusUI.groups[1].items[0].when = 'famine';
  deep(lines(s), ['$.statusUI.groups[0].when', '$.statusUI.groups[1].items[0].when']);
  assert.ok(validateSchema(s).ok, '저장은 막지 않는다');
  const bot = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../아틀리에/공방-아틀리에.json'), 'utf8')), st = engine.initState(bot);
  deep(lines(bot), []);
  assert.ok(!/세금 체납|식사 보정/.test(renderStatusHtml(bot, st)), '체납도 식사 효과도 없으면 줄이 없다');
  st.vars.tax_arrears = 2;
  assert.ok(renderStatusHtml(bot, st).includes('세금 체납'), '체납하면 뜬다');
});

test('영지 템플릿: 기근 항목은 기근일 때만 표시', () => {
  const s = fx();
  const st = engine.initState(s);
  assert.ok(!renderStatusHtml(s, st).includes('기근'));
  st.vars.famine = true;
  assert.ok(renderStatusHtml(s, st).includes('기근'));
});

test('템플릿 모드: {id} 치환 + {list:tags} 칩 + 검증', () => {
  const s = fx();
  s.vars.push({ id: 'facilities', label: '시설', type: 'list', init: ['무너진 병영', '오염된 수로'] });
  s.statusUI = { mode: 'template', collapsible: false,
    template: '<div class="ledger">재정 {gold}G / 사기 {loyalty}<ul>{facilities:tags}</ul></div>' };
  const st = engine.initState(s);
  const html = renderStatusHtml(s, st);
  assert.ok(html.includes('재정 1000G'));
  assert.ok(html.includes('<span class="sim-tag">무너진 병영</span>'));
  deep(validateSchema(s).errors, []);
  s.statusUI.template = '{ghost} {facilities:tags}';
  assert.ok(validateSchema(s).errors.some((e) => e.msg.includes('ghost')));
  s.statusUI.template = '';
  assert.ok(validateSchema(s).errors.some((e) => e.msg.includes('비어')));
});

test('tags 필터: XSS 이스케이프', () => {
  const s = fx();
  s.vars.push({ id: 'items', label: '아이템', type: 'list', init: ['<img onerror=x>'] });
  s.statusUI = { mode: 'template', template: '{items:tags}' };
  const html = renderStatusHtml(s, engine.initState(s));
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&lt;img'));
});

test('scopeCss: @keyframes/@media/주석 대응', () => {
  const css = `
/* 주석 { 중괄호 함정 } */
.vl-panel { color: red; }
@keyframes rise { from { opacity: 0; } to { opacity: 1; } }
@media (max-width: 520px) { .vl-panel { width: 94vw; } .vl-grid { gap: 0; } }
`;
  const out = scopeCss(css);
  assert.ok(out.includes('.sim-status .vl-panel{color: red;}'), '일반 셀렉터 스코핑');
  assert.ok(out.includes('from{opacity: 0;}'), 'keyframes 내부는 스코핑 금지');
  assert.ok(!out.includes('.sim-status from'), 'from에 접두사 없어야 함');
  assert.ok(out.includes('@media (max-width: 520px){.sim-status .vl-panel{'), 'media 내부는 스코핑');
  assert.ok(!out.includes('/*'), '주석 제거');
  // 중괄호 짝 검증
  const opens = (out.match(/\{/g) || []).length;
  const closes = (out.match(/\}/g) || []).length;
  eq(opens, closes, '중괄호 균형');
});

test('통짜 붙여넣기: 템플릿 속 <style> 자동 분리', () => {
  const s = fx();
  s.statusUI = { mode: 'template', collapsible: false,
    template: '<style>.vl-x { color: gold; } @keyframes f { from { opacity: 0; } }</style><div class="vl-x">재정 {gold}G</div>' };
  deep(validateSchema(s).errors, [], 'CSS 중괄호를 자리표시자로 오인하지 않음');
  const st = engine.initState(s);
  const html = renderStatusHtml(s, st);
  assert.ok(html.includes('재정 1000G'));
  assert.ok(!html.includes('<style>.vl-x'), '본문에서 style 제거됨');
  const css = buildStatusCss(s);
  assert.ok(css.includes('.sim-status .vl-x{color: gold;}'), '분리된 CSS가 스코핑되어 포함');
});

test('customCSS 스코핑', () => {
  const out = scopeCss('.sim-bar-fill { background: gold; } button, .x { color: red; }');
  assert.ok(out.includes('.sim-status .sim-bar-fill'));
  assert.ok(out.includes('.sim-status button'));
  assert.ok(out.includes('.sim-status .x'));
});

// ═══════════════════════ 실행 & 결과 ═══════════════════════
test('oneshot 무장이 조건 미충족이면 그 턴에 풀린다, hold는 남는다 (v1.14.12)', () => {
  const S = {
    simcore: '0.1', meta: { name: 'x' },
    vars: [{ id: 'place', label: '위치', type: 'enum', enum: ['마을', '들판'], init: '마을' }, { id: 'hp', label: '체력', type: 'int', init: 50, min: 0, max: 100 }],
    actions: [
      { id: 'gather', label: '채집', mode: 'oneshot', when: "place == '들판'", effects: [{ set: 'hp', expr: 'hp - 5' }] },
      { id: 'sneak', label: '잠입', mode: 'hold', when: "place == '들판'", inject: '[잠입 중]', effects: [] },
    ],
  };
  assert.ok(validateSchema(S).ok, JSON.stringify(validateSchema(S).errors));
  let st = engine.initState(S); st.meta.setupDone = true; st.vars.place = '들판';
  st = engine.toggleAction(S, st, 'gather').state; st = engine.toggleAction(S, st, 'sneak').state;
  st.vars.place = '마을';
  const r = engine.sendPhase(S, st, {});
  assert.strictEqual(r.state.meta.armed.gather, undefined, 'oneshot 해제');
  assert.strictEqual(r.state.meta.armed.sneak, true, 'hold 유지');
  assert.strictEqual(r.state.vars.hp, 50);
  assert.ok(r.changeLog.some((c) => c.id === '액션' && c.source === 'action:gather' && /취소/.test(c.to)), JSON.stringify(r.changeLog));
  assert.ok(!r.promptBlock.includes('[잠입 중]'));
  const html = renderStatusHtml({ ...S, statusUI: { mode: 'auto', changeLog: 'open', groups: [{ label: '상태', items: [{ var: 'hp' }] }] } }, r.state, r.changeLog);
  assert.ok(html.includes('🧭') && html.includes('취소'), html);
});

test('징조로 뽑아 둔 사건이 후보에서 빠지면 그 턴은 안 터뜨리고 다시 뽑는다 (v1.14.12)', () => {
  const S = {
    simcore: '0.1', meta: { name: 'x' },
    vars: [{ id: 'calm', label: '잠잠', type: 'bool', init: true }, { id: 'gold', label: '금', type: 'int', init: 0, min: 0 }],
    rules: { randomEvents: { gauge: { perTurn: 100, jitter: 0, omenAt: 50 }, table: [
      { id: 'rain', weight: 1, when: 'calm', omen: '구름이 낀다', effects: [{ set: 'gold', expr: 'gold + 1' }] },
      { id: 'wind', weight: 1, omen: '바람이 분다', effects: [{ set: 'gold', expr: 'gold + 10' }] },
    ] } },
  };
  assert.ok(validateSchema(S).ok, JSON.stringify(validateSchema(S).errors));
  let st = engine.initState(S); st.meta.setupDone = true;
  st.vars.re_gauge = 100; st.vars.re_next = 'rain'; st.vars.calm = false;
  const o1 = engine.outputPhase(S, st, {}, {}, { rng: seededRng('om', 1, 'o') });
  assert.deepStrictEqual(o1.firedEvents, [], '빠진 사건 대신 딴 사건이 터지면 안 된다');
  assert.strictEqual(o1.state.vars.re_next, 'wind', '징조를 다시 뽑는다');
  assert.strictEqual(o1.state.vars.re_gauge, 100, '게이지는 가득 찬 채 기다린다');
  const o2 = engine.outputPhase(S, o1.state, {}, {}, { rng: seededRng('om', 2, 'o') });
  assert.deepStrictEqual(o2.firedEvents, ['wind'], '다음 턴에 새 징조의 사건이 터진다');
  assert.strictEqual(o2.state.vars.gold, 10);
});

test('hold 낱말 무장은 최근 창에서 낱말이 사라지면 풀린다; 손으로 켠 hold는 그대로 (v1.14.12)', () => {
  const S = { simcore: '0.1', meta: { name: 'x' }, vars: [{ id: 'hp', label: '체력', type: 'int', init: 50, min: 0, max: 100 }],
    actions: [
      { id: 'sneak', label: '잠입', mode: 'hold', keywords: ['잠입'], inject: '[잠입 중]', effects: [] },
      { id: 'gather', label: '채집', mode: 'oneshot', keywords: ['채집'], effects: [{ set: 'hp', expr: 'hp - 1' }] },
    ] };
  assert.ok(validateSchema(S).ok, JSON.stringify(validateSchema(S).errors));
  const st = engine.initState(S); st.meta.setupDone = true;
  const r1 = engine.autoArmActions(S, st, '몰래 잠입한다', { recent: [] });
  assert.deepStrictEqual(r1.armed, ['sneak']); assert.strictEqual(r1.state.meta.autoArmed.sneak, true);
  const r2 = engine.autoArmActions(S, r1.state, '안쪽으로 간다', { recent: ['…', '몰래 잠입한다', '경비가 지나간다'] });
  assert.deepStrictEqual(r2.released, []); assert.strictEqual(r2.state.meta.armed.sneak, true, '창 안에 낱말 — 유지');
  const r3 = engine.autoArmActions(S, r2.state, '밖으로 나온다', { recent: ['a', 'b', 'c', 'd'] });
  assert.deepStrictEqual(r3.released, ['sneak']); assert.strictEqual(r3.state.meta.armed.sneak, undefined); assert.strictEqual(r3.state.meta.autoArmed.sneak, undefined);
  const r4 = engine.autoArmActions(S, r1.state, '밖으로 나온다');
  assert.deepStrictEqual(r4.released, []); assert.strictEqual(r4.state.meta.armed.sneak, true, '창을 모르면 끄지 않는다');
  const r5 = engine.autoArmActions(S, st, '그냥 걷는다', { recent: ['몰래 잠입한다'] });
  assert.deepStrictEqual(r5.armed, [], '켜는 쪽은 이번 글만');
  const manual = engine.toggleAction(S, st, 'sneak').state;
  const r6 = engine.autoArmActions(S, manual, '밖으로 나온다', { recent: [] });
  assert.deepStrictEqual(r6.released, []); assert.strictEqual(r6.state.meta.armed.sneak, true, '손으로 켠 hold는 그대로');
  const off = engine.toggleAction(S, r1.state, 'sneak').state;
  assert.strictEqual(off.meta.autoArmed.sneak, undefined, '손으로 끄면 autoArmed도 지운다');
  const r7 = engine.autoArmActions(S, st, '채집한다', { recent: [] });
  assert.deepStrictEqual(r7.armed, ['gather']); assert.strictEqual(r7.state.meta.autoArmed?.gather, undefined, 'oneshot은 창과 무관');
});

test('복사·분기 채팅 상속: 원본 찾기 + 스냅샷 베끼기 (v1.14.13)', async () => {
  const { detectInheritSource } = require('../core/session');
  const mk = (role, data) => ({ role, data });
  const src = { id: 'A', message: [mk('user', 'u0'), mk('char', 'c1 ⟦simcore:1⟧'), mk('user', 'u2'), mk('char', 'c3 ⟦simcore:3⟧')] };
  const branch = { id: 'B', message: [...src.message.slice(0, 2), mk('char', '{{specialcomment::branchedfrom::A::이름::msgid::}}')] };
  assert.deepStrictEqual(detectInheritSource(branch, []), { srcId: 'A', cut: 1, how: '분기' });
  const copy = { id: 'C', message: src.message.map((m) => ({ ...m })) };
  assert.deepStrictEqual(detectInheritSource(copy, [{ id: 'A', _placeholder: true, message: [] }, src]), { srcId: 'A', cut: 3, how: '복사' });
  assert.strictEqual(detectInheritSource(copy, [{ ...src, id: 'C' }]), null, '자기 자신은 원본이 아니다');
  assert.strictEqual(detectInheritSource({ id: 'D', message: [mk('user', 'x')] }, [src]), null);
  assert.strictEqual(detectInheritSource({ id: 'E', message: [] }, [src]), null);
  const S = { simcore: '0.1', meta: { name: 'x' }, vars: [{ id: 'gold', label: '금', type: 'int', init: 1000, min: 0 }],
    rules: { onTurn: [{ set: 'gold', expr: 'gold - 10' }] }, updater: { allow: [{ id: 'gold', maxDelta: 1000 }] } };
  const be = new MapBackend();
  const a = new SimSession(S, be, { chatId: 'A', prefix: 'sim:ch:A' });
  await a.init(-1); a.current.meta.setupDone = true;
  await a.onSend(0); await a.onOutput(1, '{"changes":{"gold":-100},"reasons":{"gold":"x"}}');
  await a.onSend(2); await a.onOutput(3, '{"changes":{"gold":-100},"reasons":{"gold":"x"}}');
  const b = new SimSession(S, be, { chatId: 'B', prefix: 'sim:ch:B' });
  assert.strictEqual(await b.hasSnapshots(), false);
  const n = await b.inheritFrom('sim:ch:A', 1);
  assert.ok(n >= 3, String(n));   // pre:0 send:0 out:1
  assert.strictEqual(await b.hasSnapshots(), true);
  assert.ok(await b.store.load('out', 1)); assert.strictEqual(await b.store.load('out', 3), null, 'cut 뒤는 안 베낀다');
  await b.init(2);
  assert.strictEqual(b.current.vars.gold, (await a.store.load('out', 1)).vars.gold);
  assert.strictEqual(b.current.meta.turn, 1);
  assert.ok(await a.store.load('out', 3), '원본은 그대로');
  assert.strictEqual(await b.inheritFrom('sim:ch:B', 1), 0, '자기 접두는 거부');
});

// ═══════════════════════ 봇 제작 설정집 (v1.16.0, core/bible) ═══════════════════════
section('봇 제작 설정집 (core/bible)');

test('정규화 — 쓰레기 입력은 빈 설정집, 종류 모르면 other, id 중복은 접미', () => {
  deep(bibleMod.normalizeBible(null), bibleMod.emptyBible());
  const b = bibleMod.normalizeBible({ sections: [{ name: '아린', kind: 'hero', body: 1 }, { id: '아린', name: '아린2' }], sim: [{ what: 'x', how: '마법' }] });
  eq(b.sections[0].kind, 'other'); eq(b.sections[0].id, '아린'); eq(b.sections[1].id, '아린-2'); eq(b.sim[0].how, '기타');
});

test('수정안 적용 — id 덮어쓰기·추가·remove·sheet 칸만·sim 통째', () => {
  let r = bibleMod.applyBibleUpdate(bibleMod.emptyBible(), { bible: { premise: 'p', sections: [{ id: 'a', kind: 'character', name: 'A', keys: 'A, 에이', body: 'b1' }], sheet: { desc: 'd' }, sim: [{ what: 'w', how: '변수' }] } });
  eq(r.ok, true); eq(r.bible.sections[0].keys.join('|'), 'A|에이'); eq(r.bible.sheet.desc, 'd'); eq(r.bible.sim.length, 1);
  r = bibleMod.applyBibleUpdate(r.bible, { bible: { sections: [{ id: 'a', body: 'b2' }, { name: '새 항목', body: 'x' }], sheet: { first: 'f' } } });
  eq(r.ok, true); eq(r.bible.sections[0].body, 'b2'); eq(r.bible.sections[0].name, 'A'); eq(r.bible.sections.length, 2);
  eq(r.bible.sheet.desc, 'd'); eq(r.bible.sheet.first, 'f'); eq(r.bible.sim.length, 1);
  r = bibleMod.applyBibleUpdate(r.bible, { bible: { remove: ['새-항목'] } });
  eq(r.ok, true); eq(r.bible.sections.length, 1);
});

test('수정안 거부 — 모르는 키·없는 kind·없는 remove id·배열 아님은 거부되고 설정집은 안 변한다', () => {
  const b0 = bibleMod.applyBibleUpdate(bibleMod.emptyBible(), { bible: { sections: [{ id: 'a', name: 'A', body: 'x' }] } }).bible;
  const r = bibleMod.applyBibleUpdate(b0, { bible: { foo: 1, sections: [{ id: 'a', kind: 'villain' }], remove: ['zzz'], sim: {} } });
  eq(r.ok, false); eq(r.errors.length, 4); eq(r.bible, b0);
  eq(bibleMod.applyBibleUpdate(b0, 'x').ok, false);
});

test('로어북 컴파일 — 리수 가져오기 형식, 본문 없는 항목 제외, order → insertorder', () => {
  const b = bibleMod.normalizeBible({ sections: [{ id: 'a', name: 'A', keys: ['A', '에이'], always: true, body: 'x', order: 5 }, { id: 'e', name: 'E', body: '' }] });
  const l = bibleMod.compileLorebook(b);
  eq(l.type, 'risu'); eq(l.ver, 1); eq(l.data.length, 1);
  deep(l.data[0], { key: 'A, 에이', comment: 'A', content: 'x', mode: 'normal', insertorder: 105, alwaysActive: true, secondkey: '', selective: false });
});

test('다이제스트 — 머리줄은 전부, 본문은 상한 안에서, 넘친 항목은 생략 표시', () => {
  const b = bibleMod.normalizeBible({ sections: [{ id: 'a', name: 'A', body: 'x'.repeat(3000) }, { id: 'b', name: 'B', body: 'y'.repeat(3000) }] });
  const d = bibleMod.bibleDigest(b, 3500);
  eq(d.omitted, 1); eq(d.text.includes('#### [b]'), true); eq(d.text.includes('(본문 생략 — 상한)'), true);
});

test('응답 가르기 — 마지막 json 펜스, 추론 블록 제거, 펜스 없으면 산문', () => {
  deep(bibleMod.splitBibleResponse('<thinking>t</thinking>말\n```json\n{"bible":{}}\n```'), { prose: '말', json: '{"bible":{}}' });
  deep(bibleMod.splitBibleResponse('그냥 말'), { prose: '그냥 말', json: null });
});

test('규약·요청문 — 분담 규칙과 형식 설명이 실린다, sim 없으면 요청문 없음', () => {
  const t = bibleMod.bibleRules().join('\n');
  eq(t.includes('로어북 = 안 변하는 것'), true); eq(t.includes('"bible"'), true); eq(t.includes('how="비밀"'), true);
  eq(bibleMod.simRequestText(bibleMod.emptyBible()), '');
  eq(bibleMod.simRequestText(bibleMod.normalizeBible({ sim: [{ what: '호감', how: '변수', why: 'w' }] })).includes('- [변수] 호감 — w'), true);
});

test('폴더(v1.17.0) — folders 덮어쓰기, sections.folder 검증(없는 폴더 거부·빈 값은 폴더 밖), 컴파일에 폴더 항목·자식 folder key', () => {
  let r = bibleMod.applyBibleUpdate(bibleMod.emptyBible(), { bible: { folders: [{ name: '기초 설정집' }], sections: [{ id: 'a', name: 'A', body: 'x', folder: '기초-설정집' }, { id: 'b', name: 'B', body: 'y' }] } });
  eq(r.ok, true); eq(r.bible.folders[0].id, '기초-설정집'); eq(r.bible.sections[0].folder, '기초-설정집'); eq(r.bible.sections[1].folder, undefined); eq(r.summary.includes('폴더 1'), true);
  eq(bibleMod.applyBibleUpdate(r.bible, { bible: { sections: [{ id: 'b', folder: 'nope' }] } }).ok, false);
  eq(bibleMod.applyBibleUpdate(r.bible, { bible: { folders: [{ id: 'x', name: 'X', key: 'k' }] } }).ok, false);   // key는 AI가 못 정한다
  r = bibleMod.applyBibleUpdate(r.bible, { bible: { sections: [{ id: 'a', folder: '' }] } });
  eq(r.ok, true); eq(r.bible.sections[0].folder, undefined);
  const b = bibleMod.normalizeBible({ folders: [{ id: 'f', name: 'F' }, { id: 'k', name: 'K', key: bibleMod.FOLDER_KEY_PREFIX + 'zzz' }, { id: 'e', name: '빈' }], sections: [{ id: 'a', name: 'A', body: 'x', folder: 'f' }, { id: 'b', name: 'B', body: 'y', folder: 'k' }, { id: 'c', name: 'C', body: 'z' }] });
  const l = bibleMod.compileLorebook(b);
  eq(l.data.length, 4); eq(l.data[0].mode, 'folder'); eq(l.data[0].comment, 'F'); eq(l.data[0].key.startsWith(bibleMod.FOLDER_KEY_PREFIX), true); eq(l.data[0].content, '');
  eq(l.data[1].folder, l.data[0].key); eq(l.data[2].folder, bibleMod.FOLDER_KEY_PREFIX + 'zzz'); eq('folder' in l.data[3], false);
  eq(bibleMod.normalizeBible({ folders: [{ name: 'f', key: 'junk' }], sections: [{ name: 's', folder: 'zzz', body: 'b' }] }).sections[0].folder, undefined);
  eq(bibleMod.bibleDigest(b).text.includes('로어북 폴더'), true); eq(bibleMod.bibleDigest(b).text.includes('· 폴더: f'), true);
});

test('원문·시트 형식(v1.17.0) — 수정안 밖, 사용자 블록은 다이제스트 뒤에, 동봉 끄기·상한', () => {
  eq(bibleMod.applyBibleUpdate(bibleMod.emptyBible(), { bible: { source: 'x' } }).ok, false);
  eq(bibleMod.bibleIsBlank(bibleMod.normalizeBible({ source: '원문' })), false);
  const ub = bibleMod.bibleUserBlocks(bibleMod.normalizeBible({ source: '원문' }), '양식');
  eq(ub.lines.join('\n').includes('## 캐릭터 시트 형식'), true); eq(ub.lines.join('\n').includes('\n양식\n'), true); eq(ub.lines.join('\n').includes('## 적재한 원문'), true);
  eq(ub.source.on, true); eq(ub.source.truncated, false);
  eq(bibleMod.bibleUserBlocks(bibleMod.normalizeBible({ source: '원문', sourceOn: false }), '').lines.length, 0);
  eq(bibleMod.bibleUserBlocks(bibleMod.normalizeBible({ source: 'x'.repeat(60000) }), '', 1024).source.truncated, true);
});

// ═══════════════════════ 추첨 효과 (v1.18.0, core/sample) ═══════════════════════
section('추첨 효과 (core/sample)');

test('추첨 — 중복 없이 n개, 가중치 0은 안 뽑힘, 같은 시드면 같은 명단, 모자라면 있는 만큼', () => {
  const cands = [{ name: 'a', weight: 1 }, { name: 'b', weight: 1 }, { name: 'c', weight: 0 }, { name: 'd', weight: 5 }];
  const r1 = sampleMod.drawSample(cands, 3, {}, rngMod.seededRng('c', 1, 's')), r2 = sampleMod.drawSample(cands, 3, {}, rngMod.seededRng('c', 1, 's'));
  deep(r1, r2); eq(r1.length, 3); eq(new Set(r1).size, 3); eq(r1.includes('c'), false);
  eq(sampleMod.drawSample(cands, 10, {}, rngMod.seededRng('c', 2, 's')).length, 3);
});

test('추첨 — 그룹 max 상한, affinity로 같은 그룹이 같이(>1)·흩어짐(<1)', () => {
  const grp = [{ name: 'g1', group: 'g' }, { name: 'g2', group: 'g' }, { name: 'g3', group: 'g' }, { name: 'h1', group: 'h' }, { name: 'h2', group: 'h' }];
  for (let i = 0; i < 30; i++) { const r = sampleMod.drawSample(grp, 4, { g: { max: 1 } }, rngMod.seededRng('m', i, 's')); eq(r.filter((x) => x[0] === 'g').length <= 1, true); eq(r.length, 3); }
  let together = 0, apart = 0;
  for (let i = 0; i < 200; i++) {
    if (sampleMod.drawSample(grp, 2, { g: { affinity: 100 }, h: { affinity: 100 } }, rngMod.seededRng('a', i, 's')).map((x) => x[0]).join('') .match(/^(.)\1$/)) together++;
    if (!sampleMod.drawSample(grp, 2, { g: { affinity: 0.01 }, h: { affinity: 0.01 } }, rngMod.seededRng('b', i, 's')).map((x) => x[0]).join('').match(/^(.)\1$/)) apart++;
  }
  eq(together > 180, true); eq(apart > 180, true);
});

test('추첨 효과 — 풀→목록(leader·exclude·maxItems), 목록 변수가 후보, append, stable 고르기', () => {
  const schema = { vars: [{ id: 'res', type: 'list', init: [], maxItems: 3 }, { id: 'here', type: 'list', init: [] }, { id: 'ban', type: 'list', init: [] }, { id: 'lead', type: 'text', init: '' }, { id: 'pick', type: 'enum', enum: ['a', 'b', 'c', 'd'], init: 'a' }],
    pools: [{ id: 'npc', items: ['a', 'b', { name: 'c', weight: 2, group: 'x' }, { name: 'd', group: 'x' }], groups: { x: { max: 1 } } }] };
  const state = { vars: { res: [], here: [], ban: ['a'], lead: '', pick: 'a' } };
  const lk = (n) => state.vars[n]; const log = [];
  sampleMod.applySampleEffect(schema, state, { sample: 'npc', into: 'res', n: 10, leader: 'lead', exclude: 'ban' }, lk, rngMod.seededRng('e', 1, 's'), log, 'test');
  // 후보 b·c·d (a는 exclude) 중 그룹 x(c·d)는 최대 1 → b + (c|d) = 2명에서 멈춘다 (n·maxItems보다 그룹 상한이 먼저)
  eq(state.vars.res.length, 2); eq(state.vars.res.includes('a'), false); eq(state.vars.lead, state.vars.res[0]); eq(log.length, 2);
  eq(state.vars.res.filter((x) => x === 'c' || x === 'd').length, 1);
  sampleMod.applySampleEffect(schema, state, { sample: 'res', into: 'here', n: 'count(res) - 1' }, lk, rngMod.seededRng('e', 2, 's'), log, 'test');
  eq(state.vars.here.length, 1); eq(state.vars.here.every((x) => state.vars.res.includes(x)), true);
  state.vars.here = ['zz'];
  sampleMod.applySampleEffect(schema, state, { sample: 'npc', into: 'here', n: 1, append: true, leader: 'pick' }, lk, rngMod.seededRng('e', 3, 's'), log, 'test');
  eq(state.vars.here.length, 2); eq(state.vars.here[0], 'zz'); eq(state.vars.pick, state.vars.here[1]);
  const base = () => 0.1, st = () => 0.2, fr = () => 0.3; base.stable = st; base.free = fr; const bare = () => 0.5;
  eq(sampleMod.pickRng(base, true), st); eq(sampleMod.pickRng(base, false), fr); eq(sampleMod.pickRng(base, undefined), base); eq(sampleMod.pickRng(bare, false), bare);
  eq(sampleMod.effectTargets({ sample: 'npc', into: 'res', leader: 'lead' }).join(','), 'res,lead'); eq(sampleMod.effectTargets({ set: 'x' }).length, 0);
});

test('추첨 검증 — 풀·효과 오류와 경고', () => {
  const base = () => ({ simcore: '0.1', meta: { name: 't' }, vars: [{ id: 'res', type: 'list', init: [] }, { id: 'g', type: 'int', init: 0 }, { id: 'e', type: 'enum', enum: ['a', 'zz'], init: 'a' }],
    pools: [{ id: 'p', items: ['a', 'b'] }], rules: { events: [{ id: 'x', when: 'count(res) == 0', once: true, effects: [{ sample: 'p', into: 'res', n: 2 }] }] }, statusUI: { mode: 'auto', groups: [] } });
  eq(validateSchema(base()).ok, true);
  let s = base(); s.rules.events[0].effects = [{ sample: 'zz', into: 'g', stable: 1 }];
  let r = validateSchema(s); eq(r.ok, false); eq(['.sample', '.into', '.n', '.stable'].every((k) => r.errors.some((x) => x.path.endsWith(k))), true);
  s = base(); s.rules.events[0].effects[0].leader = 'e'; r = validateSchema(s); eq(r.errors.some((x) => x.msg.includes("'e'에 풀 'p'의 후보가 없음")), true);
  s = base(); s.pools[0].id = 'g'; eq(validateSchema(s).errors.some((x) => x.msg.includes('겹칩니다')), true);
  s = base(); s.pools[0].items.push('a'); eq(validateSchema(s).errors.some((x) => x.msg.includes("중복 후보: 'a'")), true);
  s = base(); s.pools = 'x'; eq(validateSchema(s).errors.some((x) => x.path === '$.pools'), true);
});

(async () => {
  let passed = 0, failed = 0;
  const failures = [];
  for (const item of queue) {
    if (item.kind === 'section') { console.log(`\n■ ${item.name}`); continue; }
    try {
      await item.fn();
      passed++;
      console.log(`  ✓ ${item.name}`);
    } catch (e) {
      failed++;
      failures.push({ name: item.name, e });
      console.log(`  ✗ ${item.name}\n     ${e.message}`);
    }
  }
  console.log(`\n${'─'.repeat(40)}`);
  console.log(`통과 ${passed} / 실패 ${failed}`);
  if (failed > 0) {
    console.log('\n실패 상세:');
    for (const f of failures) console.log(`- ${f.name}:\n  ${f.e.stack?.split('\n').slice(0, 4).join('\n  ')}`);
    process.exit(1);
  }
})();
