const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.74.0 📰 주간 신문 — 나오는 날 · 표는 시스템이 · 글은 보조가 · 못 받았을 때 · 지난 호 · 본편에 가는 한 줄. 화면은 test-gazette-ui.js
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC, E = SC.require('engine'), G = SC.require('gazette'), V = SC.require('gazetteview'), P = SC.require('party'), { validateSchema } = SC.require('validate'), J = JSON.stringify;
let pass = 0, fail = 0; const ck = (n, ok, x = '') => { if (ok) pass++; else { fail++; console.log(`✗ ${n} → ${String(x).slice(0, 700)}`); } };
const bot = (f = () => {}) => { const s = {
  simcore: '0.1', meta: { name: '신문 시험' }, time: { start: '2187-04-01 08:00', advance: 'explicit', calendar: 'gregorian', expose: ['weekday', 'hour', 'month', 'dom', 'elapsed'] },   // 2187-04-01은 일요일
  vars: [{ id: 'milk', label: '우유값', type: 'int', init: 12, min: 0, max: 99 }, { id: 'up', label: '오름', type: 'int', init: 3, min: -9, max: 9 }, { id: 'sub', label: '구독', type: 'bool', init: true }, { id: 'sale', label: '세일', type: 'int', init: 0, min: 0, max: 9 },
    { id: 'skip_day', label: '날', type: 'int', init: 0, min: 0, max: 99 }, { id: 'skip_min', label: '분', type: 'int', init: 0, min: 0, max: 1440 }],
  actions: [{ id: 'next', label: '하루', effects: [{ set: 'skip_day', expr: '1' }] }, { id: 'week', label: '이레', effects: [{ set: 'skip_day', expr: '7' }] }, { id: 'night', label: '밤샘', effects: [{ set: 'skip_min', expr: '18 * 60' }] },
    { id: 'join', label: '구독하기', instant: true, effects: [{ set: 'sub', expr: 'true' }] }],
  updater: { allow: [{ id: 'milk' }] }, promptState: { template: '[현황] {milk}' },
  gazette: { on: true, name: '주간 시험', motto: '작은 일도', by: '회관 2층', day: '월', when: 'sub', desk: '작은 마을의 신문', facts: ['우유 한 병에 {milk}원', '{sale > 0 ? "세일 중" : ""}'], topics: ['가', '나', '다', '라', '마'],
    columns: [{ title: '살림', ask: '값을 풀어 쓴다', every: true }, { title: '편지', ask: '이웃의 편지' }, { title: '옛날', ask: '옛이야기' }],
    boards: [{ title: '시세', rows: [{ label: '우유', value: '{milk}원', note: '{up > 0 ? "▲" + up : ""}', tone: '{up > 0 ? "up" : "down"}' }, { label: '세일', value: '{sale}일', when: 'sale > 0' }] }, { title: '날씨', look: 'strip', rows: [{ label: '월', value: '☀️', note: '20°' }] }, { title: '없는 표', when: 'sale > 0', rows: [{ label: 'x', value: 'y' }] }],
    photos: [{ name: '호수', img: 'bg.lake' }, { name: '역', img: 'bg.station', when: 'sale > 0' }] },
  party: { label: '태블릿', nav: 'apps', tabs: [{ id: 'paper', label: '신문', icon: '📰', panel: 'gazette' }] } }; f(s); return s; };
const boot = (s) => { const st = E.initState(s); st.meta.setupDone = true; return st; };
const PAPER = { lead: { title: '벤치의 주인', sub: '셋이나 나타났다', body: '벤치를 두고 말이 많았다. 노인이 제 자리라 한다.\n\n이장은 벤치를 더 놓겠다고 했다.', photo: '호수', caption: '말썽이 난 물가' }, briefs: [{ title: '염소', body: '염소를 찾았다.' }, { title: '분수', body: '분수가 멈췄다.' }, { title: '빵', body: '빵이 식었다.' }, { title: '넷째', body: '남는 기사' }], columns: [{ name: '살림', title: '우유가 귀하다', body: '우유가 올랐다.' }, { name: '편지', title: '부탁', body: '노래해 주세요.' }], ads: ['장화를 찾습니다', '낚싯대 팝니다', '셋째'] };
const turn = (s, st, { arm = [], paper = null, changes = {} } = {}) => { let x = st; for (const a of arm) x = E.toggleAction(s, x, a).state; const send = E.sendPhase(s, x, { rng: () => 0.5 }), aux = E.buildAuxPrompt(s, send.state, '장면', '', ''); return { p: send.promptBlock, aux, sent: send.state, st: E.outputPhase(s, send.state, changes, {}, { rng: () => 0.5, gazette: paper }).state }; };
const last = (st) => st.gazette.issues.at(-1);

{ // 나오는 날
  const s = bot(), a = turn(s, boot(s)), b = turn(s, a.st, { arm: ['next'], paper: PAPER }), c = turn(s, b.st), i = last(b.st);
  ck('시작한 일요일에는 아무것도 없다 — 상태 · 본편 · 보조', !a.st.gazette.issues.length && !a.p.includes('신문') && !a.aux.includes(G.HEADING), J(a.st.gazette));
  ck('월요일 답에서 1호 — 그 답의 보조 호출이 글을 쓴다', b.aux.includes(G.HEADING) && b.aux.includes('주간 시험 1호 (2187년 4월 2일 월요일)') && i.no === 1 && i.date === '2187년 4월 2일 월요일', J([i, b.aux.slice(-900)]));
  ck('요청 — 편집국 · 사실(빈 줄은 빠짐) · 거리 둘 · 꼭지 · 쓸 수 있는 사진만 · 형식', b.aux.includes('- 편집국: 작은 마을의 신문') && b.aux.includes('· 우유 한 병에 12원') && !b.aux.split(G.HEADING)[1].includes('세일') && /다뤄 볼 거리: . \/ .\n/.test(b.aux) && b.aux.includes('"살림" — 값을 풀어 쓴다') && b.aux.includes('하나를 그대로: 호수.') && !b.aux.includes('· 역') && b.aux.includes('"gazette": {"lead"') && b.aux.includes('· 시세 — 우유 12원 ▲3\n') && b.aux.includes('· 날씨 — 월 ☀️ 20°'), b.aux);
  const cap = st => E.auxRequest(s, st, '장면', '', '').cap - Math.max(400, E.auxOutputBudget(s, st, '장면'));
  ck('원고를 요청한 턴만 1900 가산', cap(b.sent) === 1900 && cap(c.sent) === 0, '');
  ck('실린 것 — 1면 · 사진 · 기사 셋까지 · 꼭지 둘 · 광고 둘까지. 기다리는 표시는 없어진다', i.lead.t === '벤치의 주인' && i.lead.s === '셋이나 나타났다' && i.lead.b.split('\n').length === 2 && J(i.photo) === J({ n: '호수', i: 'bg.lake', c: '말썽이 난 물가' }) && i.briefs.length === 3 && i.cols.length === 2 && i.cols[0].k === '살림' && i.ads.length === 2 && !i.wait && !i.ask && !('tries' in i), J(i));
  ck('표는 시스템이 — 조건이 안 맞는 줄과 표는 빠지고 색이 붙는다', J(i.boards) === J([{ t: '시세', r: [['우유', '12원', '▲3', 'up']] }, { t: '날씨', s: 1, r: [['월', '☀️', '20°', '']] }]), J(i.boards));
  ck('다음 답부터는 안 부탁한다. 같은 주에 또 안 나온다', !c.aux.includes(G.HEADING) && c.st.gazette.issues.length === 1, '');
  ck('본편 — 온 날은 왔다는 것만, 그 뒤로는 1면 제목과 첫 문장', b.p.includes('새 호가 왔다') && !b.p.includes('벤치') && c.p.includes('1면 「벤치의 주인」 — 벤치를 두고 말이 많았다.') && !c.p.includes('노인이') && c.p.includes('「염소」'), J([b.p, c.p]));
  const wed = turn(s, turn(s, c.st, { arm: ['next'] }).st), mon2 = turn(s, c.st, { arm: ['week'], paper: PAPER });
  ck('수요일에도 그 주 신문 이야기 · 다음 월요일은 2호', wed.p.includes('벤치의 주인') && last(mon2.st).no === 2 && last(mon2.st).date.includes('4월 9일') && mon2.st.gazette.issues.length === 2, J(last(mon2.st).date));
  ck('지난 호를 되풀이하지 말라고 이른다', mon2.aux.includes('1호 「벤치의 주인」 · 「염소」'), '');
  const jump = turn(s, turn(s, a.st, { arm: ['next', 'week'] }).st, { arm: ['week'] });
  ck('몇 주를 건너뛰면 마지막 월요일 것만, 번호는 주 수대로', jump.st.gazette.issues.length === 2 && last(jump.st).no === 3, J(jump.st.gazette.issues.map((x) => x.no)));
}
{ // 새벽 · 꼭지 돌기
  const s = bot(), a = turn(s, boot(s), { arm: ['night'] });
  ck('자정을 넘겨 깨어 있는 월요일 새벽 두 시 — 아직 안 왔다', E.makeLookup(s, a.st.vars)('hour') === 2 && !a.st.gazette.issues.length, J(a.st.gazette));
  let st = turn(s, boot(s), { arm: ['next'], paper: PAPER }).st; const seen = [], top = [];
  for (let k = 0; k < 4; k++) { const t = turn(s, st, { arm: ['week'], paper: PAPER }); seen.push(/"편지"/.test(t.aux) ? '편지' : /"옛날"/.test(t.aux) ? '옛날' : '?'); top.push(/거리: (.*)\n/.exec(t.aux)[1]); st = t.st; }
  ck('꼭지는 한 호씩 돌고, 거리는 이어지는 호에서 안 겹친다', J(seen) === J(['편지', '옛날', '편지', '옛날']) && new Set(top).size === 4 && top.every((x, i) => !i || !x.split(' / ').some((y) => top[i - 1].split(' / ').includes(y))), J([seen, top]));
}
{ // 못 받았을 때
  const s = bot(), z = turn(s, boot(s)).st, a = turn(s, z, { arm: ['next'] }), b = turn(s, a.st), c = turn(s, b.st);
  ck('원고를 못 받으면 다음 답에 한 번만 더 — 표는 벌써 읽힌다', a.aux.includes(G.HEADING) && b.aux.includes(G.HEADING) && !c.aux.includes(G.HEADING) && last(c.st).wait === 1 && last(c.st).boards.length === 2, J(last(c.st)));
  ck('그 뒤에도 본편에 아직 안 온 것을 지어내라고 하지 않는다', !b.p.includes('[신문]') && !c.p.includes('[신문]'), b.p);
  const st = E.clone(c.st); st.vars.milk = 40;
  ck('[지금 받아 보기] — 월요일에 굳은 사실로. 답을 실으면 끝', G.askPrompt(s, st).includes('우유 한 병에 12원') && G.fill(s, st, G.parseAsk('```json\n' + J({ gazette: PAPER }) + '\n```', E.extractJsonObject)) && last(st).lead.t === '벤치의 주인' && G.askPrompt(s, st) === null, G.askPrompt(s, st));
  ck('겉포장 없이 온 원고도 받는다. 1면이 없으면 안 받은 것', !!G.parseAsk(J(PAPER), E.extractJsonObject)?.lead && !G.fill(s, E.clone(c.st), { briefs: PAPER.briefs }) && G.parseAsk('모르겠어요', E.extractJsonObject) === null, '');
  const next = turn(s, c.st, { arm: ['week'], paper: PAPER });
  ck('끝내 못 받은 지난 호는 표만 남는다', !next.st.gazette.issues[0].wait && !next.st.gazette.issues[0].ask && next.st.gazette.issues[0].boards.length === 2 && last(next.st).lead, '');
  const odd = turn(s, z, { arm: ['next'], paper: { lead: { title: '<b>제목</b>', body: '**굵게** ' + '길다. '.repeat(400), photo: '역' }, columns: [{ title: '순서대로', body: '이름 없이' }] } }), i = last(odd.st);
  ck('이상한 원고 — 태그와 강조를 걷고, 길면 문장 끝에서 자르고, 못 쓰는 사진은 뺀다', i.lead.t === '제목' && i.lead.b.startsWith('굵게 길다.') && i.lead.b.length <= G.CAPS.BODY && i.lead.b.endsWith('.') && !i.photo && i.cols[0].k === '살림' && i.cols[0].t === '순서대로' && !i.briefs, J(i).slice(0, 300));
}
{ // 구독 · 리롤 · 읽음
  const s = bot((x) => { x.vars[2].init = false; }), a = turn(s, turn(s, boot(s)).st, { arm: ['next'] });
  ck('안 받아 보면 안 온다', !a.st.gazette.issues.length && !a.p.includes('신문'), '');
  const j = E.runInstant(s, a.st, 'join').state; E.earn(s, j, 'panel');
  ck('주중에 구독하면 이번 주 것부터 — 단추를 누른 자리에서 와 있다', j.gazette.issues.length === 1 && last(j).date.includes('4월 2일') && turn(s, j).aux.includes(G.HEADING), J(j.gazette));
  const one = turn(bot(), turn(bot(), boot(bot())).st, { arm: ['next'], paper: PAPER }), again = E.outputPhase(bot(), one.sent, {}, {}, { rng: () => 0.5, gazette: { lead: { title: '다시 쓴 1면', body: '글.' } } }).state;
  ck('리롤 — 같은 호를 다시 쓴다', again.gazette.issues.length === 1 && last(again).no === 1 && last(again).lead.t === '다시 쓴 1면', J(again.gazette));
  const view = (st) => P.partyView(bot(), st, { actionStates: [] }).tabs[0], st = one.st, before = view(st);
  ck('앱 — 안 읽은 숫자와 1면 제목. 펴면 없어진다', before.badge === 1 && before.sub === '1호 — 벤치의 주인' && G.markRead(st) && view(st).badge === 0 && !G.markRead(st), J([before.badge, before.sub]));
  const w = turn(bot(), turn(bot(), boot(bot())).st, { arm: ['next'] }).st;
  ck('원고를 기다리는 호는 펴 봐도 읽은 것이 아니다', view(w).badge === 1 && !G.markRead(w) && view(w).badge === 1, '');
  const k = bot((x) => { x.gazette.keep = 2; }); let z = boot(k); for (let n = 0; n < 5; n++) z = turn(k, z, { arm: n ? ['week'] : ['next'], paper: PAPER }).st;
  const v = G.gazetteView(k, z), old = G.gazetteView(k, z, v.prev);
  ck('모아 둔 만큼만 남고 앞뒤로 넘긴다', z.gazette.issues.length === 2 && v.next === null && v.last && old.next === v.issue.no && old.prev === null && !old.last, J([v.prev, old.next]));
}
{ // 켜지 않은 봇 · key로 내는 봇 · 하던 판
  const off = bot((x) => { delete x.gazette; x.party.tabs = []; }), a = turn(off, boot(off), { arm: ['next'] });
  ck('안 켠 봇 — 상태도 글도 그대로', !('gazette' in a.st) && !a.p.includes('신문') && !a.aux.includes('신문'), '');
  const s = bot((x) => { delete x.gazette.day; x.gazette.key = 'floor(milk / 10)'; }), z = turn(s, boot(s)), y = turn(s, z.st, { changes: { milk: 15 } }), x2 = turn(s, y.st), st = E.clone(x2.st); st.vars.milk = 31; const n = turn(s, st, { paper: PAPER });
  ck('key — 켠 순간의 값에서 시작해 바뀔 때마다 한 호. 번호는 하나씩', !z.st.gazette.issues.length && last(y.st).no === 1 && x2.st.gazette.issues.length === 1 && last(n.st).no === 2 && last(n.st).lead, J([y.st.gazette.issues.length, n.st.gazette.issues.map((q) => q.no)]));
  const b = bot(), old = turn(off, turn(off, boot(off), { arm: ['week', 'next'] }).st, { arm: ['next'] }).st, now = turn(b, old);
  ck('하던 판에 켜면 바로 이번 주 신문이 온다', now.st.gazette.issues.length === 1 && now.aux.includes(G.HEADING), J(now.st.gazette));
}
{ // 그림 · 검증
  const st = turn(bot(), turn(bot(), boot(bot())).st, { arm: ['next'], paper: PAPER }).st, v = G.gazetteView(bot(), st), h = V.paperHtml({ ...v, issue: { ...v.issue, lead: { ...v.issue.lead, t: '<script>&' } } }, { spin: 10 });
  ck('종이 — 제호 · 날짜 · 표 · 기사 · 사진 자리. 글자는 안전하게, 처음 펼 때만 돈다', ['주간 시험', '제 1 호', '2187년 4월 2일 월요일', '회관 2층', 'data-gz-pic="bg.lake"', 'gz-up', 'gz-st', '장화를 찾습니다'].every((x) => h.includes(x)) && !h.includes('<script>') && h.includes('gz-in') && !V.paperHtml(v, {}).includes('gz-in') && !V.paperHtml(v, { spin: V.SPIN + 1 }).includes('gz-in'), h.slice(0, 600));
  ck('아직 없을 때 · 원고를 기다릴 때 · 받는 중', V.paperHtml({ ...v, issue: null }).includes('월요일') && V.paperHtml({ ...v, issue: { no: 1, boards: [], wait: 1 } }).includes('data-gz-get') && /disabled/.test(V.paperHtml({ ...v, issue: { no: 1, boards: [], wait: 1 } }, { busy: true })), '');
  ck('CSS — 모두 태블릿 안에만 걸린다', V.PANEL_CSS.split('\n').every((r) => r.startsWith('#sc-game ') || /^@(keyframes gz-|container|media)/.test(r)) && !/[;{,]#sc-game \d/.test(V.PANEL_CSS), '');
  const errs = (f) => { const r = validateSchema(bot(f)); return [r.errors.map((e) => e.path + ' ' + e.msg), r.warnings.map((e) => e.path + ' ' + e.msg)]; };
  ck('검증 — 그대로는 오류도 경고도 없다', !errs()[0].length && !errs()[1].filter((x) => x.includes('gazette')).length, J(errs()));
  const bad = [[(x) => { x.gazette.day = '망'; }, '요일은'], [(x) => { delete x.gazette.day; }, '언제 나오는지'], [(x) => { delete x.time; x.vars = x.vars.filter((q) => !q.id.startsWith('skip_')); x.actions = []; }, '시간 체계'], [(x) => { x.gazette.facts.push('{nope}'); }, 'nope'], [(x) => { x.gazette.columns.push({ title: 'x' }); }, 'ask'], [(x) => { x.gazette.photos.push({ name: 'x' }); }, 'img'], [(x) => { x.gazette.boards.push({ title: 'x', rows: [] }); }, '줄이 하나는'], [(x) => { x.gazette.briefs = 9; }, '0~5']];
  ck('검증 — 틀린 것마다 까닭을 댄다', bad.every(([f, w]) => errs(f)[0].some((e) => e.includes(w))), J(bad.map(([f, w]) => [w, errs(f)[0].slice(0, 2)])));
  ck('검증 — 펼칠 앱이 없으면 알린다. 신문이 없는 봇의 신문 앱은 오류', errs((x) => { x.party.tabs = []; })[1].some((e) => e.includes('펼칠 앱이')) && errs((x) => { delete x.gazette; })[0].some((e) => e.includes('gazette가 없습니다')), '');
  const s = G.sampleView(bot()); ck('편집기 미리 보기 — 표는 처음 값으로', s.issue.boards[0].r[0][1] === '12원' && V.paperHtml(s).includes('1면 기사의 제목'), '');
}
console.log(`test-gazette: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
