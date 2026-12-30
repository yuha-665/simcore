// 접힌 기능, 한 벌/여러 벌, 동적 이름, 효과, 옛 봇의 단축 표기까지 검사한다.
const assert = require('node:assert/strict'), F = require('../core/fields'), Ed = require('../core/editor');
const { validateSchema } = require('../core/validate'), C = require('../core/checkpoint');
let pass = 0, fail = 0;
function test(name, f) {
  try { f(); pass++; } catch (e) { console.error('FAIL', name, e.message); fail++; }
}
const bad = { typo: true, _note: '메모' };
for (const [path, s] of [
  ['shop.exchange', { shop: { exchange: bad } }], ['shops[0].exchange[0]', { shops: [{ exchange: [bad] }] }],
  ['board.hot', { board: { hot: bad } }], ['questBoard', { questBoard: bad }],
  ['map.sheets[0].places[0]', { map: { sheets: [{ places: [bad] }] } }],
  ['scenario.acts[0]', { scenario: { acts: [bad] } }], ['secrets[0].tiers[0]', { secrets: [{ tiers: [bad] }] }],
  ['fronts[0].stages[0]', { fronts: [{ stages: [bad] }] }], ['checkpoint', { checkpoint: bad }],
  ['liveChoices[1].tags[0]', { liveChoices: [null, { tags: [bad] }] }], ['liveChoices', { liveChoices: bad }],
  ['pools[0].groups.기사', { pools: [{ items: ['유나'], groups: { 기사: bad } }] }],
  ['sheets.items[0].slots[0]', { sheets: { items: [{ slots: [bad] }] } }],
  ['calendar.marks[0]', { calendar: { marks: [bad] } }],
  ['statusUI.groups[0].items[0].bar', { statusUI: { groups: [{ items: [{ bar: bad }] }] } }],
]) test(path, () => {
  assert.deepEqual(F.unknownFields(s).map(x => [x.path, x.key]), [['$.' + path, 'typo']]);
});
test('여러 벌의 효과 위치와 축약형', () => {
  const effects = [{ checkpoint: 'save' }];
  const s = { liveChoices: [{ tags: [{ effects }] }], fronts: [{ stages: [{ effects }] }], scenario: { acts: [{ onEnter: effects }] }, questBoard: { cancel: [{ set: 'a', expr: '1' }] } };
  assert.deepEqual(C.allEffectLists(s).map(x => x.path).sort(), ['$.fronts[0].stages[0].effects', '$.liveChoices[0].tags[0].effects', '$.scenario.acts[0].onEnter']);
  assert.equal(C.allEffectLists({ liveChoices: s.liveChoices[0] })[0].path, '$.liveChoices.tags[0].effects');
});
test('편집기에서 상점 시세식·기본 지도와 추가 장·여러 벌·후보 풀의 참조 구별', () => {
  const s = { vars: [], shops: [{ id: 'a', priceMul: { 식량: 'rate * 2' } }], map: { sheets: [{ exits: [{ known: 'found' }] }] }, liveChoices: { tags: [{ effects: [{ set: 'stat', expr: 'luck' }] }] }, pools: [{ items: ['stat'] }] };
  const idx = Ed.varReferenceIndex(s);
  for (const [id, area] of [['rate','상점'],['found','지도'],['luck','보조 갈림길']]) assert.ok(idx.get(id)?.some(x => x.where.includes(area)), id);
  assert.equal(idx.get('stat').length, 1);
});
test('후보 풀 오타는 한 번만', () => {
  const v = validateSchema({ simcore: '0.1', vars: [], pools: [{ id: 'p', items: ['한 명'], typo: 1 }] });
  assert.equal(v.warnings.filter(x => x.msg.includes('typo')).length, 1);
});
console.log('[test-catalog] ' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
