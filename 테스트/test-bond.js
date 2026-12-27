const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.67.0 💞 관계 단계 — 단계 이름 · 하루 상한 · 둘만의 장면 · 되돌리기 · 태도 · 카드 · 톡. 계획: docs/plans/2026-12-27-관계-단계.md
// 화면은 test-bond-ui.js가 진짜 크롬으로 본다.
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC, E = SC.require('engine'), M = SC.require('bond'), P = SC.require('papers'), V = SC.require('paperview'), BV = SC.require('bondview'), G = SC.require('messenger'), W = SC.require('castsound'), { validateSchema } = SC.require('validate'), ED = SC.require('editor');
const R = [], ck = (n, ok, x = '') => R.push([!!ok, n, x]), J = JSON.stringify, clone = (x) => JSON.parse(J(x));

const BOT = {
  simcore: '0.1', meta: { name: '관계 시험' },
  vars: [['ann_love', 0, 100], ['ann_bond', 0, 4], ['bell_love', 0, 100], ['bell_bond', 0, 4], ['skip_min', 0, 1440], ['skip_day', 0, 3650]].map(([id, init, max]) => ({ id, label: id, type: 'int', init, min: 0, max })).concat([{ id: 'bell_in', label: '벨', type: 'bool', init: false }, { id: 'busy', label: '바쁨', type: 'bool', init: false }]),
  derived: [{ id: 'close', label: '가까운가', expr: 'bond_ann == "친숙" or ann_bond >= 2' }],
  time: { start: '2026-04-01 08:00', advance: 'explicit', expose: ['date', 'clock', 'hour', 'minute', 'elapsed'] },
  promptState: { template: '앤 {bond_ann} · 부르는 사람 {bond_ready} · 만날 사람 {bond_ask}' },
  updater: { allow: [{ id: 'ann_love', maxGain: 3, maxLoss: 5 }, { id: 'bell_love', maxGain: 3, maxLoss: 5 }, { id: 'skip_min' }, { id: 'skip_day' }] },
  bonds: { on: true, label: '인연', perDay: 5, ready: 'not busy',
    stages: [{ name: '낯섦', manner: '용건만 말한다' }, { name: '친숙', note: '농담', opens: '먼저 톡이 온다', manner: '농담을 건다', first: 3 }, { name: '친애' }, { name: '연모' }, { name: '상애' }],
    people: [{ id: 'ann', name: '앤', value: 'ann_love', stage: 'ann_bond', img: 'ann.smile', x: 48, y: 20, manners: ['앤은 무뚝뚝하다'], scenes: ['가게 문을 닫고 {name}이 우유를 꺼낸다. 사이는 {from}에서 {to}로.'] }, { id: 'bell', name: '벨', value: 'bell_love', stage: 'bell_bond', when: 'bell_in' }] },
};
const bot = (f) => { const s = clone(BOT); if (f) f(s); return s; };
const boot = (s = BOT, vars = {}) => { const t = E.initState(s); t.meta.setupDone = true; Object.assign(t.vars, vars); return E.reconcileState(s, t); };
const send = (s, st) => E.sendPhase(s, clone(st), { rng: () => 0.5 });
const out = (s, st, changes = {}) => E.outputPhase(s, clone(st), changes, {}, { rng: () => 0.5 }).state;
const turn = (s, st, changes) => { const a = send(s, st); return { prompt: a.promptBlock, mid: a.state, st: out(s, a.state, changes) }; };
const ask = (s, st, id) => { const c = clone(st), r = M.askBond(s, c, id); return { ...r, st: c }; };

// ── ① 옵트인 · 검증 ──
{
  const off = bot((s) => { delete s.bonds; s.derived = []; s.promptState.template = '앤'; }), on = bot((s) => { s.bonds.on = false; s.derived = []; s.promptState.template = '앤'; });
  const a = turn(off, boot(off)), b = turn(on, boot(on));
  ck('안 적은 봇 · 끈 봇 — 상태와 프롬프트가 같다', !('bonds' in a.st) && !('papers' in a.st) && !('bond_ask' in a.st.vars) && J(a) === J(b), J(Object.keys(b.st)));
  const v = validateSchema(bot()); ck('본보기 — 오류 0 · 경고 0', !v.errors.length && !v.warnings.length, J([v.errors, v.warnings]));
  const bad = (f, re, k = 'errors') => validateSchema(bot(f))[k].some((e) => re.test(e.msg));
  ck('검증 — 단계 하나뿐 · 이름 없는 단계', bad((s) => { s.bonds.stages.length = 1; }, /둘 이상/) && bad((s) => { delete s.bonds.stages[1].name; }, /이름\(name\)/), '');
  ck('검증 — 없는 변수 · 글 변수 · 최대가 모자람', bad((s) => { s.bonds.people[0].value = 'none'; }, /숫자 변수/) && bad((s) => { s.bonds.people[0].stage = 'bell_in'; }, /정수 변수/) && bad((s) => { s.vars[0].max = 50; }, /영영 다음 단계/) && bad((s) => { s.vars[1].max = 2; }, /마지막 단계/), '');
  ck('검증 — 같은 id · 같은 이름 · 쓰는 이름 · 겹치는 변수', bad((s) => { s.bonds.people[1].id = 'ann'; }, /둘이에요/) && bad((s) => { s.bonds.people[1].name = '앤'; }, /둘이에요/) && bad((s) => { s.bonds.people[1].id = 'ready'; }, /시스템이 쓰는/) && bad((s) => { s.vars.push({ id: 'bond_ann', label: 'x', type: 'int', init: 0 }); }, /관계 단계가 쓰는 이름/), '');
  ck('검증 — 글 속의 없는 변수, {name} · {from} · {to}는 장면에서만', bad((s) => { s.bonds.people[0].scenes[0] = '{nope}'; }, /nope/) && bad((s) => { s.bonds.people[0].manners[0] = '{from}'; }, /from/), '');
  ck('경고 — 단계 변수를 AI에게 열었다 · 시간 없는 하루 상한 · 장면이 남는다', bad((s) => { s.updater.allow.push({ id: 'ann_bond' }); }, /updater\.allow에서 빼/, 'warnings') && bad((s) => { delete s.time; s.updater.allow.length = 2; }, /시간 체계/, 'warnings') && bad((s) => { s.bonds.people[0].scenes = ['1', '2', '3', '4', '5']; }, /4개까지/, 'warnings'), '');
  ck('경고 — 태블릿인데 앱이 없다, 있으면 조용하다', bad((s) => { s.party = { nav: 'apps', tabs: [{ id: 'a', label: '가', template: 'x' }] }; }, /관계 앱이 없어요/, 'warnings') && !validateSchema(bot((s) => { s.party = { nav: 'apps', tabs: [{ id: 'a', label: '가', panel: 'bonds' }] }; })).errors.length, '');
}

// ── ② 이름과 하루 상한 ──
{
  const st = boot(BOT, { ann_love: 40 }), look = E.makeLookup(BOT, st.vars);
  ck('지금 단계의 이름을 식과 글에서 읽는다', look('bond_ann') === '낯섦' && !look('close') && !!E.makeLookup(BOT, { ...st.vars, ann_bond: 1 })('close') && look('bond_ready') === '', '');
  ck('단계 변수가 범위 밖이어도 이름은 나온다', E.makeLookup(BOT, { ...st.vars, ann_bond: 99 })('bond_ann') === '상애' && E.makeLookup(BOT, { ...st.vars, ann_bond: -3 })('bond_ann') === '낯섦', '');
  ck('첫 전송 전에도(자리를 만들기 전) 읽힌다', E.makeLookup(BOT, E.initState(BOT).vars)('bond_ask') === '' && M.bondView(BOT, E.initState(BOT)).people.length === 1, '');
  let s = st; const got = [];
  for (let i = 0; i < 4; i++) { s = turn(BOT, s, { ann_love: 3, bell_love: 3 }).st; got.push(s.vars.ann_love); }
  ck('AI가 올리는 것은 하루 5까지 — 사람마다 따로', J(got) === '[43,45,45,45]' && s.vars.bell_love === 5, J([got, s.vars.bell_love]));
  const next = turn(BOT, turn(BOT, s, { skip_day: 1 }).st, { ann_love: 3 }).st;
  ck('날이 바뀌면 다시 오른다', next.vars.ann_love === 48, next.vars.ann_love);
  ck('내려가는 것은 상한과 상관없다', turn(BOT, s, { ann_love: -4 }).st.vars.ann_love === 41, '');
  const p1 = E.buildAuxPrompt(BOT, turn(BOT, st, { ann_love: 3 }).mid, '앤이 웃었다', '안녕', ''), p2 = E.buildAuxPrompt(BOT, turn(BOT, turn(BOT, st, { ann_love: 3 }).st).mid, '앤이 웃었다', '안녕', '');
  ck('보조에게 오늘 남은 몫을 알린다', /ann_love[^\n]*증가 최대 \+3/.test(J(p1).replace(/\\n/g, '\n')) && /ann_love[^\n]*증가 최대 \+2/.test(J(p2).replace(/\\n/g, '\n')), '');
  const no = bot((x) => { delete x.bonds.perDay; }); let t = boot(no); for (let i = 0; i < 3; i++) t = turn(no, t, { ann_love: 3 }).st;
  ck('상한을 안 적으면 그대로 오른다', t.vars.ann_love === 9, t.vars.ann_love);
  let f = boot(BOT, { ann_love: 98 }); f = turn(BOT, f, { ann_love: 3 }).st;
  ck('가득 차면 멈춘다 — 저절로 넘어가지 않는다', f.vars.ann_love === 100 && f.vars.ann_bond === 0 && E.makeLookup(BOT, f.vars)('bond_ready') === '앤', J(f.vars));
}

// ── ③ 둘만의 장면 ──
{
  const st = boot(BOT, { ann_love: 100 }), no = ask(BOT, boot(BOT, { ann_love: 99 }), 'ann'), a = ask(BOT, st, 'ann');
  ck('덜 찼으면 못 건다', !no.armed && /다 차지/.test(no.blocked) && no.st.vars.bond_ask === '', J(no.blocked));
  ck('걸고, 한 번 더 누르면 푼다', a.armed && a.st.vars.bond_ask === '앤' && ask(BOT, a.st, 'ann').st.vars.bond_ask === '', '');
  ck('바쁜 때(ready)나 없는 사람은 못 건다', /만날 수 없/.test(ask(BOT, boot(BOT, { ann_love: 100, busy: true }), 'ann').blocked) && !!ask(BOT, st, 'zzz').blocked && /만날 수 없/.test(ask(BOT, boot(BOT, { bell_love: 100 }), 'bell').blocked), '');
  ck('그 사람만 못 만나는 때(people.ready)', /만날 수 없/.test(ask(bot((s) => { s.bonds.people[0].ready = 'not busy and ann_bond > 9'; }), st, 'ann').blocked), '');
  const t = turn(BOT, a.st, { ann_love: 3 }), line = t.prompt.split('\n').find((l) => l.startsWith('[둘만의 장면]')) || '';
  ck('다음 답이 그 장면이 된다 — 이름 · 앞뒤 단계가 채워진다', /가게 문을 닫고 앤이 우유를/.test(line) && /사이는 낯섦에서 친숙로/.test(line) && !/[{}]/.test(line), line);
  ck('답이 다 온 뒤에 오르고 0부터', t.mid.vars.ann_bond === 0 && t.st.vars.ann_bond === 1 && t.st.vars.ann_love === 0 && t.st.vars.bond_ask === '' && !t.st.bonds.go, J([t.mid.vars, t.st.vars]));
  const card = t.st.papers.now[0];
  ck('카드 한 장이 마지막 쪽에 — 앞뒤 단계와 열린 것', t.st.papers.now.length === 1 && card.look === 'bond' && card.p === 1 && J(card.bond) === J(['낯섦', '친숙', 1, 5]) && card.note === '먼저 톡이 온다' && card.photo.people[0][0] === 'ann.smile', J(card));
  ck('다음 답에는 장면도 카드도 없다', !/둘만의 장면/.test(turn(BOT, t.st).prompt) && !turn(BOT, t.st).st.papers.now.length, '');
  ck('리롤 — 같은 전송 상태에서 다시 받아도 한 번만 오른다', out(BOT, t.mid, {}).vars.ann_bond === 1 && out(BOT, t.mid, {}).papers.now.length === 1, '');
  ck('답을 못 받았으면 걸어 둔 채 그대로다', a.st.vars.bond_ask === '앤' && a.st.vars.ann_bond === 0, '');
  const lost = turn(BOT, { ...a.st, vars: { ...a.st.vars, busy: true } });
  ck('그새 못 만나게 됐으면 풀리고 보통 답이 된다', !/둘만의 장면/.test(lost.prompt) && lost.st.vars.ann_bond === 0 && lost.st.vars.ann_love === 100 && lost.st.vars.bond_ask === '', '');
  const D0 = SC.require('diagnose').writerMap(BOT);
  ck('진단 — 단계를 바꾸는 곳이 없다고 하지 않는다', D0.ann_bond?.has('관계') && D0.ann_love?.has('관계'), J(Object.keys(D0)));
  const week = bot((s) => { s.vars.push({ id: 'job', label: '일', type: 'enum', enum: ['일', '쉼'], init: '일' }); s.time.expose.push('weekday'); s.actions = [{ id: 'sleep', label: '잠', mode: 'oneshot', dayClose: true, effects: [{ set: 'skip_day', expr: '1' }] }]; s.schedule = { days: Object.fromEntries(['월', '화', '수', '목', '금', '토'].map((d) => [d, 'job'])), settleDay: '일', fastForward: { days: ['월', '화', '수', '목', '금'] } }; });
  const fs0 = ask(week, boot(week, { ann_love: 100 }), 'ann').st, run = E.armFastForward(week, fs0, true), jump = turn(week, run.state), after = turn(week, jump.st);
  ck('⏩로 며칠을 넘긴 답에서는 미루고, 그다음 답에서 만난다', run.armed && jump.mid.meta.ffRan?.days > 0 && !/둘만의 장면/.test(jump.prompt) && jump.st.vars.bond_ask === '앤' && jump.st.vars.ann_bond === 0 && /둘만의 장면/.test(after.prompt) && after.st.vars.ann_bond === 1, J([run.blocked, jump.mid.meta.ffRan, jump.st.vars.bond_ask, after.st.vars.ann_bond]));
  const other = turn(BOT, ask(BOT, boot(BOT, { bell_in: true, bell_love: 100 }), 'bell').st);
  ck('장면을 안 적은 사람은 기본 글로', /벨의 이야기다\. 둘만 남은 자리에서/.test(other.prompt) && other.st.vars.bell_bond === 1 && !other.st.papers.now[0].photo, '');
  const top = boot(BOT, { ann_love: 100, ann_bond: 4 });
  ck('마지막 단계는 더 안 오른다', !!ask(BOT, top, 'ann').blocked && E.makeLookup(BOT, top.vars)('bond_ready') === '', '');
  const fin = turn(BOT, ask(BOT, boot(BOT, { ann_love: 100, ann_bond: 3 }), 'ann').st).st;
  ck('마지막 단계의 카드는 특별하다', fin.vars.ann_bond === 4 && fin.papers.now[0].badge === 1 && V.framesOf({ cfg: P.paperConfig(BOT), list: fin.papers.now })[0].snd === 'bondtop', '');
}

// ── ④ 메인에게 가는 사이 ──
{
  const p = send(BOT, boot(BOT, { ann_love: 30 })).promptBlock, tie = p.slice(p.indexOf('[사이]')).split('\n');
  ck('함께 있는 사람만, 사람의 태도가 먼저', tie[1] === '- 앤(낯섦): 앤은 무뚝뚝하다.' && !p.includes('벨'), J(tie.slice(0, 3)));
  const q = send(BOT, boot(BOT, { ann_love: 100, ann_bond: 1, bell_in: true })).promptBlock;
  ck('안 적은 단계는 단계의 태도로, 가득 찬 사람은 망설인다', /- 앤\(친숙\): 농담을 건다\. 요즘 할 이야기가/.test(q) && /- 벨\(낯섦\): 용건만 말한다/.test(q), '');
  ck('머리말을 바꿀 수 있다', /\[사이\] 매니저와의 사이다/.test(send(bot((s) => { s.bonds.guide = '매니저와의 사이다'; }), boot()).promptBlock), '');
}

// ── ⑤ 결과 종이 · 업적과 함께 ──
{
  const both = bot((s) => { s.papers = { on: true, items: [{ id: 'm', look: 'memo', when: 'ann_bond == 1', title: '쪽지' }] }; s.achievements = { on: true, items: [{ id: 'near', name: '친해졌다', when: 'ann_bond >= 1' }] }; }), t = turn(both, ask(both, boot(both, { ann_love: 100 }), 'ann').st).st;
  ck('같은 답에서 카드 → 종이, 업적은 새 단계를 읽는다', J(t.papers.now.map((x) => x.look)) === '["bond","memo"]' && !!t.ach.got.near, J(t.papers.now));
  ck('종이를 끈 봇도 카드는 나온다', turn(bot((s) => { s.papers = { on: false, items: [] }; }), ask(BOT, boot(BOT, { ann_love: 100 }), 'ann').st).st.papers.now.length === 1, '');
  ck('소리 끄기', P.paperConfig(bot((s) => { s.bonds.sound = false; })).sound === false && P.paperConfig(BOT).sound === true, '');
}

// ── ⑥ 톡 ──
{
  const s = bot((x) => { x.messenger = { firstChance: 0.04, cooldown: 0, firstGap: 6, people: { 앤: { voice: '무뚝뚝' } }, rooms: [{ id: 'ann', members: ['앤'] }, { id: 'bell', members: ['벨'], when: 'bell_in' }] }; x.party = { nav: 'apps', tabs: [{ id: 't', label: '톡', panel: 'messenger' }, { id: 'b', label: '인연', panel: 'bonds' }] }; });
  ck('검증 — firstGap', !validateSchema(s).errors.length && validateSchema(bot((x) => { x.messenger = { ...s.messenger, firstGap: -1 }; })).errors.some((e) => /0~60/.test(e.msg)), J(validateSchema(s).errors));
  const count = (bond) => { let n = 0; for (let t = 0; t < 3000; t++) { const st = boot(s, { ann_bond: bond }); st.meta.turn = t; if (G.auxSpec(s, st, E.makeLookup)) n++; } return n; }, a = count(0), b = count(1);
  ck('가까운 사람이 먼저 더 자주 보낸다 (세 배)', a > 60 && b > a * 2.3 && b < a * 3.7, J([a, b]));
  const st = boot(s, { ann_bond: 1 }); let hit = null; for (let t = 10; !hit; t++) { st.meta.turn = t; if (G.auxSpec(s, st, E.makeLookup)) hit = t; }
  const spec = G.auxSpec(s, st, E.makeLookup); st.msgr.rooms[0].lastIn = hit - 5;
  ck('톡이 오간 뒤에는 쉰다', !G.auxSpec(s, st, E.makeLookup) && (st.msgr.rooms[0].lastIn = hit - 6, !!G.auxSpec(s, st, E.makeLookup)), hit);
  ck('답장 요청에 사이가 실린다', /유저와의 사이: 친숙 — 농담을 건다/.test(spec), spec.slice(0, 200));
}

// ── ⑦ 그림 · 앱 · 편집기 ──
{
  const t = turn(BOT, ask(BOT, boot(BOT, { ann_love: 100 }), 'ann').st).st, pops = P.papersOf(BOT, t), html = V.popsHtml(pops, { pages: 3, at: 0, fresh: true, pic: (n) => `u/${n}` });
  ck('글에 얹는 조각 — 마지막 쪽, 그림과 이름', html.shows[0].r === 2 && /src="u\/ann\.smile"/.test(html.html) && />앤</.test(html.html) && /<span>낯섦<\/span>/.test(html.html) && !/style="[^"]*--/.test(html.html), html.html.slice(0, 300));
  ck('그림이 없으면 아이콘으로', !/<img/.test(V.popsHtml(pops, { pic: () => '' }).html), '');
  const all = V.messageRules({}).join(''), lean = V.messageRules({ bond: false }).join('');
  ck('카드가 안 뜨는 글에는 그 규칙을 안 싣는다 — 다른 종이의 규칙은 그대로', !/ppr-b(?:q|f|w|hs)\b|ppr-bup/.test(lean) && /ppr-box/.test(lean) && /ppr-bh\{|ppr-bh[^s]/.test(lean) && all.length > lean.length + 2000, J([all.length, lean.length]));
  ck('한 줄로도 보인다', /ppr-bs/.test(V.stripHtml(pops)) && /친숙/.test(V.stripHtml(pops)), '');
  ck('소리 둘', ['bond', 'bondtop'].every((k) => W.render(k)?.length > 100000), '');
  const v = M.bondView(BOT, boot(BOT, { ann_love: 100, bell_in: true, bell_love: 7 })), app = BV.appHtml(v);
  ck('앱 — 사람마다 한 칸, 찬 사람만 단추', v.people.length === 2 && (app.match(/data-bnd-ask/g) || []).length === 1 && /둘이 이야기하기/.test(app) && /7 \/ 100/.test(app) && /data-bnd-img="ann\.smile"/.test(app), app.slice(0, 200));
  ck('앱 — 걸어 둔 사람 · 없는 사람 · 다음에 열리는 것', /다음 입력에 시작/.test(BV.appHtml(M.bondView(BOT, ask(BOT, boot(BOT, { ann_love: 100 }), 'ann').st))) && !/벨/.test(BV.appHtml(M.bondView(BOT, boot()))) && /먼저 톡이 온다/.test(BV.appHtml(M.bondView(BOT, boot()))), '');
  ck('앱 — 이름의 꺾쇠를 거른다', !/<b><i>/.test(BV.appHtml(M.bondView(bot((s) => { s.bonds.people[0].name = '<i>앤'; }), boot()))), '');
  ck('편집기 — 변수를 지우면 어디서 쓰는지 알린다', typeof ED === 'object' && /관계 단계/.test(J(ED.varReferenceIndex(BOT).get('ann_love'))) && /관계 단계/.test(J(ED.varReferenceIndex(BOT).get('ann_bond'))), '');
}

const bad = R.filter((r) => !r[0]);
for (const [, n, x] of bad) console.log(`❗ ${n} :: ${x}`);
console.log(`[test-bond] ${R.length - bad.length}/${R.length} 통과`);
process.exit(bad.length ? 1 : 0);
