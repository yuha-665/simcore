const fs = require('fs');
const path = require('path');
const vm = require('vm');
const repo = process.env.SIMCORE_SOURCE || 'C:/claude/simcore';
const core = name => require(path.join(repo, 'core', name + '.js'));
const clone = value => JSON.parse(JSON.stringify(value));
const templates = core('templates').TEMPLATES;
const accepted = fs.existsSync(path.join(__dirname,'accepted-sample')) ? path.join(__dirname,'accepted-sample') : path.join(__dirname,'../simcore-visual-guide');
const base = JSON.parse(fs.readFileSync(path.join(accepted, 'examples/status.json'), 'utf8'));
const fromTest = (file, start, end, expression) => {
  const src = fs.readFileSync(path.join(repo, '테스트', file), 'utf8');
  const a = src.indexOf(start), b = src.indexOf(end, a);
  if (a < 0 || b <= a) throw new Error('Fixture boundary: ' + file);
  return JSON.parse(JSON.stringify(vm.runInNewContext(src.slice(a, b) + '\n' + expression, { clone }, { timeout: 1000 })));
};
const fixtures = { base, blank: clone(templates.blank.schema) };
for (const key of ['daily', 'rpg', 'trpg', 'business', 'romance', 'smith', 'fleet', 'idol']) fixtures[key] = clone(templates[key].schema);
fixtures.board = fromTest('test-board.js', 'const S = {', '// ── 검증', 'S');
fixtures.messenger = fromTest('test-messenger.js', 'const S = {', '// ── 어댑터', 'S');
fixtures.quest = fromTest('test-quest.js', 'const S = {', "console.log('━━ 검증", 'S');
fixtures.fight = fromTest('test-fight.js', 'const S = {', 'const K = ', 'S');
fixtures.front = fromTest('test-front.js', 'const HINT1 = ', 'const RNG = ', 'BASE');
fixtures.checkpoint = fromTest('test-checkpoint.js', 'const BASE = {', 'const RNG = ', 'BASE');
fixtures.choices = fromTest('test-choices.js', 'const S = {', 'const fresh = ', 'S');
fixtures.choices.rules.events = [fixtures.choices.rules.events[0]];
fixtures.choices.statusUI.groups[0].items = ['gold','military','mood'].map(v => ({ var: v }));
fixtures.gauge = fromTest('test-gauge.js', 'const OMEN = ', 'const fresh = ', 'BASE');
fixtures.sheets = fromTest('test-map-sheets.js', 'const BASE = {', 'const st = ', 'TWO');
delete fixtures.sheets.map.sheets[0].bg;
fixtures.shop = JSON.parse(fs.readFileSync(path.join(accepted, 'examples/shop.json'), 'utf8'));
fixtures.map = JSON.parse(fs.readFileSync(path.join(accepted, 'examples/map.json'), 'utf8'));
fixtures.variables = clone(base);
fixtures.variables.vars.push({ id: 'rested', label: '휴식 완료', type: 'bool', init: false }, { id: 'memo', label: '메모', type: 'text', init: '여관에서 출발', maxLength: 120 });
fixtures.variables.derived = [{ id: 'hp_ratio', label: '체력 비율', expr: 'hp / 100 * 100', format: '{v}%' }];
fixtures.variables.statusUI.groups[0].items.push({ var: 'hp_ratio' });
fixtures.actions = clone(base);
fixtures.actions.vars[0].init = 50;
fixtures.actions.actions = [{ id: 'rest', label: '휴식', mode: 'oneshot', effects: [{ set: 'hp', expr: 'min(hp + 20, 100)' }], inject: '잠시 쉬며 체력을 회복한다.' }];
fixtures.commands = clone(base);
fixtures.commands.vars[1].cmd = '금';
fixtures.commands.promptState.template += ' · 명령 {commands}';
fixtures.rules = clone(base);
fixtures.rules.vars.push({ id: 'gifted', label: '지원금 받음', type: 'bool', init: false });
fixtures.rules.rules = {
  onTurn: [{ set: 'gold', expr: 'gold + 5' }],
  events: [{ id: 'welcome', when: 'gold >= 105 and not gifted', once: true, effects: [{ set: 'gold', expr: 'gold + 30' }, { set: 'gifted', expr: 'true' }], notify: '첫 모험 지원금 30 G를 받았다.' }],
};
fixtures.rules.directives = [{ id: 'hurt', when: 'hp <= 30', text: '체력이 낮다. 인물의 움직임과 대사에 피로를 반영한다.' }];
fixtures.pool = clone(base);
fixtures.pool.vars.push({ id: 'residents', label: '오늘 만난 사람', type: 'list', init: [], maxItems: 5 });
fixtures.pool.pools = [{ id: 'npc_pool', label: '마을 사람 후보', items: ['아린', '브란', '세실', '단', '엘라'] }];
fixtures.pool.actions = [{ id: 'visit', label: '광장에 가기', mode: 'oneshot', effects: [{ sample: 'npc_pool', into: 'residents', n: 3, stable: true }] }];
fixtures.pool.statusUI.groups[0].items = [{ var: 'residents' }];
fixtures.live = clone(base);
fixtures.live.liveChoices = {
  label: '다음 길', when: 'true', chance: 1, count: [2, 3], strict: 'last', worst: '대기', timeout: 2,
  tags: [{ id: '탐사', desc: '숲 입구로 나아가기', effects: [{ set: 'location', expr: "'숲 입구'" }] }, { id: '휴식', desc: '안전한 곳에서 회복', effects: [{ set: 'hp', expr: 'min(hp + 10, 100)' }] }, { id: '대기', desc: '아무 선택도 하지 않고 기다리기' }],
  guide: '마을을 떠날지 쉬어 갈지 선택하게 한다. 위험한 행동을 강요하지 않는다.', desc: '어느 길로 갈까?',
};
fixtures.ai = clone(base);
fixtures.ai.suggest = { count: 3 };
fixtures.ai.updater.contextTurns = 4;
fixtures.ai.updater.allow[0].mentions = ['체력', '상처', '다쳤', '회복'];
fixtures.ai.updater.allow.push({ id: 'bag' });
fixtures.ai.vars[0].desc = '전투 피해와 회복만 반영. 상점 구매로는 바꾸지 않는다.';
fixtures.protected = clone(base);
fixtures.protected.vars[0].keep = true;
fixtures.protected.meta.instruction = '체력은 0~100, 소지금은 0 이상. 기존 변수 이름을 유지한다.';
fixtures.calendar = clone(base);
fixtures.calendar.time = { start: '2026-05-18 08:00', advance:'explicit', expose:['date','clock','elapsed'] };
fixtures.calendar.vars.push({ id:'schedule', label:'일정', type:'list', init:[], maxItems:20, itemMaxLength:80 });
fixtures.calendar.vars.push({ id:'skip_day',label:'흐른 날',type:'int',init:0,min:0,max:3650 });
fixtures.calendar.calendar = { label:'모험 일정', list:'schedule', marks:[{label:'장날',weekday:'금'},{label:'월말 정산',dom:28}] };
fixtures.calendar.rules = { onTurn:[{list:'schedule',expire:'elapsed'}] };
fixtures.calendar.updater.allow.push({ id:'schedule' });
fixtures.calendar.updater.allow.push({ id:'skip_day',maxGain:3650 });
fixtures.calendar.promptState.template += ' · {date} {clock} · 일정 {schedule}';
fixtures.checks = clone(base);
fixtures.checks.checks = [{ id:'explore', label:'탐사 판정',roll:'rand(1, 20)',mod:'2',vs:'12',grades:[{when:'roll == 20',label:'대성공'},{when:'total >= vs',label:'성공'},{label:'실패'}] }];
fixtures.checks.actions = [{ id:'try',label:'탐사',mode:'oneshot',check:'explore' }];
fixtures.assets = clone(base);
fixtures.assets.assets = { packs:[{ id:'arin',enabled:true,source:'이 봇 자체',sep:'_',format:'<img="{name}">',usage:'아린이 말할 때 대사 앞에 한 장.',slots:[{id:'who',label:'인물',values:['arin']},{id:'emo',label:'감정',values:['normal','smile','worried'],fallback:'normal'}]}] };
fixtures.exchange = clone(fixtures.shop);
fixtures.exchange.vars.push({id:'won',label:'원화',type:'int',init:10000,min:0});
fixtures.exchange.shop.sellFrom='bag';fixtures.exchange.shop.sellRate=0.5;
fixtures.exchange.shop.exchange={var:'won',rate:1000,spread:0.1,label:'원화 환전'};

for (const [id, s] of Object.entries(fixtures)) {
  if (['board','messenger','quest','fight','front','checkpoint','choices','gauge','sheets'].includes(id)) s.meta.name = '그림가이드 · ' + ({ board:'마을 게시판',messenger:'연락처와 문자',quest:'의뢰판',fight:'라운드 전투',front:'무대 뒤',checkpoint:'회귀',choices:'갈림길',gauge:'사건 게이지',sheets:'여러 장 지도' }[id]);
}
const bible = { version: 1, title: '숲 옆 마을의 기록', premise: '작은 마을에서 의뢰를 해결하며 숲의 비밀을 찾는다.', sections: [{ id: 'village', kind: 'place', name: '시작 마을', keys: ['시작 마을'], always: true, text: '숲 입구와 가까운 작은 마을. 여관과 잡화점, 광장이 있다.' }, { id: 'arin', kind: 'character', name: '아린', keys: ['아린'], text: '마을의 안내인. 처음 온 여행자에게 길을 알려 준다.' }], sheet: { name: '숲 옆 마을', desc: '작은 마을에서 시작하는 모험.', first: '여관 문을 열자 아린이 손을 흔든다.' }, sim: ['체력과 소지금', '물약을 파는 잡화점', '방문한 곳이 남는 지도'] };
bible.sections.forEach(section => { section.body = section.text; delete section.text; });
bible.sim = bible.sim.map(what => ({ what, how:'기타', why:'플레이 중 변하는 상태를 시스템이 기록한다.' }));

function validateAll() {
  return Object.fromEntries(Object.entries(fixtures).map(([id, schema]) => {
    const v = core('validate').validateSchema(schema);
    return [id, { ok: v.ok, errors: v.errors, warnings: v.warnings }];
  }));
}
if (require.main === module) {
  const results = validateAll();
  for (const [id, v] of Object.entries(results)) if (!v.ok || v.warnings.length) console.log(id, JSON.stringify(v));
  console.log('Fixtures', Object.keys(fixtures).length, 'Invalid', Object.values(results).filter(v => !v.ok).length);
  if (Object.values(results).some(v => !v.ok)) process.exitCode = 1;
}
module.exports = { repo, accepted, core, clone, fixtures, bible, validateAll };
