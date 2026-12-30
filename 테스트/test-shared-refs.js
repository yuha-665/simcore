// 편집기·패치·진단·되감기가 같은 자리를 보는지, 사용자가 받는 결과로 검사한다.
const P = require('../core/patch'), Ed = require('../core/editor'), G = require('../core/engine');
const { validateSchema } = require('../core/validate'), assert = require('node:assert/strict');
let pass = 0, fail = 0;
function test(name, run) {
  try { run(); pass++; } catch (e) { console.error('FAIL', name, e.message); fail++; }
}
const num = id => ({ id, type: 'int', label: id, init: 1 });
const base = { simcore: '0.1', meta: { name: '검사' }, vars: [num('gold')], actions: [{ id: 'work', label: '일', effects: [] }] };
test('충돌 시 개명한 액션에만 보상 허용', () => {
  const patch = P.parsePatch({ add: { actions: [{ id: 'work', label: '채광', effects: [] }], allow: [{ id: 'gold', whenArmed: ['work'], maxDelta: 5 }] } }).patch;
  const r = P.applyPatch(base, patch, { 'actions:work': { rename: 'mine' } });
  assert.ok(r.ok, JSON.stringify(r.errors));
  for (const [id, n] of [['work', 0], ['mine', 1]]) {
    const armed = G.toggleAction(r.schema, G.initState(r.schema), id);
    const s = G.sendPhase(r.schema, armed.state, { rng: () => 0.3 }).state;
    assert.equal(G.auxAllowList(r.schema, '', s).length, n);
  }
  assert.deepEqual(patch.add.allow[0].whenArmed, ['work']);
});
const entries = () => ({
  vars: [{ ...num('gold'), quiet: 'gold > 1' }],
  randomEvents: [{ id: 'chance', weight: 'gold + 1' }],
  checks: [{ id: 'test', grades: [{ gain: 'gold * 2' }] }],
  allow: [{ id: 'gold', values: { gold: 'gold == 2' } }],
  directives: [{ id: 'text', text: 'gold {gold + 1} {gold:은/는} {gold2} {has(items, "gold") ? gold : 1}' }],
});
for (const [name, pick, expected] of [
  ['장부 조건', a => a.vars[0].quiet, 'coin > 1'],
  ['패치 가중치 식', a => a.randomEvents[0].weight, 'coin + 1'],
  ['전투 등급', a => a.checks[0].grades[0].gain, 'coin * 2'],
  ['선택지 값 조건', a => a.allow[0].values.gold, 'coin == 2'],
  ['글 속 식과 리터럴', a => a.directives[0].text, 'gold {coin + 1} {coin:은/는} {gold2} {has(items, "gold") ? coin : 1}'],
]) test(name, () => {
  const a = entries();
  P.renameInPatch({ update: a }, 'vars', 'gold', 'coin');
  assert.equal(pick(a), expected);
});
for (const [where, path, data] of [
  ['편성표', 'requires', { party: { tabs: [{ items: [{ var: 'level', requires: 'gold > 0' }] }] } }],
  ['편성표', 'badge', { party: { tabs: [{ badge: 'gold + 1' }] } }],
  ['편성표', 'bar', { party: { home: { bar: ['{gold + 1}'] } } }],
  ['주간 일정', 'days', { schedule: { days: { 월: 'gold' } } }],
  ['주간 일정', 'report', { schedule: { fastForward: { report: ['gold'] } } }],
  ['AI 상태요약', 'template', { promptState: { template: '{gold + 1}' } }],
]) test('사용처와 삭제 안내 ' + path, () => {
  const s = { ...base, ...data };
  const hits = Ed.varReferenceIndex(s).get('gold') || [];
  assert.ok(hits.some(x => x.where === where), JSON.stringify(hits));
  const result = Ed.planVarPurge(s, ['gold']);
  assert.ok([...result.blockers, ...result.notes].join().includes(where), JSON.stringify(result.errors));
});
test('가짜 상점 문구만으로 출력 상한을 늘리지 않음', () => {
  const state = G.initState(base);
  const msg = '시스템 상점 첫 입고 [생방송 채팅] 먼저 메시지를 보낼';
  assert.equal(typeof G.auxRequest, 'function');
  const r = G.auxRequest(base, state, msg, '', '');
  assert.equal(r.cap, 400);
  assert.equal(r.prompt, G.buildAuxPrompt(base, state, msg, '', ''));
});
test('변수와 템플릿 전용 이름 구별', () => {
  const s = { vars: [], bonds: { scene: '{name}과 {from}에서 {to}까지 {gift + 1}' },
    papers: { items: [{ title: '{was_gold + 1}' }] }, gazette: { name: '{port} 소식' } };
  const idx = Ed.varReferenceIndex(s);
  for (const local of ['name', 'from', 'to', 'was_gold']) assert.equal(idx.has(local), false, local);
  for (const id of ['gold', 'gift', 'port']) assert.equal(idx.has(id), true, id);
});
test('방송을 끈 동안에는 후원 효과가 고정 변수 진단을 가리지 않는다', () => {
  const { writerMap } = require('../core/diagnose');
  const stream = { on:false, gift:{ chance:50, table:[{amount:10}], effects:[{set:'gold',expr:'gold + gift'}] } };
  const s = { ...base, stream };
  assert.equal(writerMap(s).gold?.has('방송') || false, false);
  assert.ok(Ed.varReferenceIndex(s).get('gold').some(x => x.where.includes('방송')));
});
test('파생식과 최상위 랜덤 발동률도 같은 변수 이름 변경을 따른다', () => {
  const patch = { add:{ derived:[{ id:'wealth', expr:'gold + 1' }] }, randomEventsChance:'gold / 100' };
  P.renameInPatch(patch, 'vars', 'gold', 'coin');
  assert.equal(patch.add.derived[0].expr, 'coin + 1');
  assert.equal(patch.randomEventsChance, 'coin / 100');
});
test('켜진 업적의 등급 보상과 개별 효과를 모두 센다', () => {
  const { writerMap } = require('../core/diagnose');
  const achievements = { on:true, items:[{ id:'start', name:'출발', when:'gold > 0', effects:[{ set:'coin', expr:'1' }] }],
    rewards:[{ tier:'bronze', effects:[{ set:'gold', expr:'gold + 1' }] }] };
  const writers = writerMap({ ...base, achievements });
  for (const id of ['coin', 'gold']) assert.ok(writers[id]?.has('업적'), id);
  achievements.on = false;
  assert.ok(!writerMap({ ...base, achievements }).gold);
});
console.log('[test-shared-refs] ' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
