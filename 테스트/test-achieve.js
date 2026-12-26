const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.63.0 🏅 업적 — 이루는 법 · 셈 · 보상 · 인물에게 알리기 · 하던 채팅에 켜기 · 난이도 · 다른 채팅 기록 · 글에 얹는 조각. 설계: docs/design-업적.md
// 화면은 test-achieve-ui.js가 진짜 크롬으로 본다.
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC, E = SC.require('engine'), M = SC.require('achieve'), V = SC.require('achview'), vn = SC.require('vn'), W = SC.require('castsound'), { validateSchema } = SC.require('validate');
const R = [], ck = (n, ok, x = '') => R.push([!!ok, n, x]), J = JSON.stringify, clone = (x) => JSON.parse(J(x));

const BOT = {
  simcore: '0.1', meta: { name: '업적 시험' },
  vars: [{ id: 'gold', label: '돈', type: 'int', init: 10, min: 0, max: 99999 }, { id: 'mood', label: '기분', type: 'int', init: 50, min: 0, max: 100 }, { id: 'debt', label: '빚', type: 'int', init: 100, min: 0, max: 999 }, { id: 'sold', label: '판 날', type: 'bool', init: false }, { id: 'hard', label: '난이도', type: 'enum', enum: ['쉬움', '보통', '어려움'], init: '보통' }, { id: 'week', label: '주', type: 'int', init: 3, min: 1, max: 99 }],
  actions: [{ id: 'pay', label: '갚기', mode: 'oneshot', effects: [{ set: 'debt', expr: '0' }] }, { id: 'earn', label: '벌기', instant: true, effects: [{ set: 'gold', expr: 'gold + 100' }] }],
  achievements: {
    on: true, names: ['동', '은', '금', '사파이어'], stamp: '{week}주차', mode: 'hard', maker: '공장',
    rewards: [{ tier: 'top', effects: [{ set: 'mood', expr: 'mood + 10' }] }],
    items: [
      { id: 'rich', name: '부자', desc: '돈 100', tier: 'bronze', group: '돈', have: 'gold', need: '100' },
      { id: 'free', name: '우리 공장', desc: '빚을 다 갚았다.', tier: 'top', group: '돈', when: 'debt == 0', effects: [{ set: 'gold', expr: 'gold + 1' }] },
      { id: 'often', name: '단골', desc: '세 번 팔았다', tier: 'silver', group: '가게', count: 'sold', need: '3' },
      { id: 'brave', name: '험한 길', desc: '어려움에서 돈 100', tier: 'gold', group: '가게', have: 'gold', need: '100', modes: ['어려움'] },
      { id: 'veil', name: '비밀', desc: '돈이 없다', tier: 'bronze', group: '숨은 것', hidden: true, hint: '바닥', when: 'gold == 0' },
    ],
  },
};
const bot = (f) => { const s = clone(BOT); if (f) f(s); return s; };
const boot = (s = BOT, vars = {}) => { const t = E.initState(s); t.meta.setupDone = true; Object.assign(t.vars, vars); return E.reconcileState(s, t); };
/** 한 번 주고받기 — sent(전송 뒤에 고칠 것) */
const turn = (s, st, { arm = [], out = {} } = {}) => { const a = clone(st); for (const id of arm) a.meta.armed[id] = true; const send = E.sendPhase(s, a, { rng: () => 0.5 }), mid = clone(send.state); Object.assign(mid.vars, out); const o = E.outputPhase(s, mid, {}, {}, { rng: () => 0.5 }); return { send, prompt: send.promptBlock, st: o.state, o }; };
const got = (st) => Object.keys(st.ach.got).sort().join();

// ── ① 옵트인 · 검증 ──
{
  const off = bot((s) => { delete s.achievements; }), t = turn(off, boot(off));
  ck('안 적은 봇 — 상태에도 프롬프트에도 없다', !('ach' in t.st) && !/업적|큰일/.test(t.prompt), J(Object.keys(t.st)));
  ck('끈 봇도 같다', !('ach' in boot(bot((s) => { s.achievements.on = false; }))), '');
  const v = validateSchema(bot()); ck('본보기 — 오류 0 · 경고 0', !v.errors.length && !v.warnings.length, J(v));
  const bad = (f, re, k = 'errors') => validateSchema(bot(f))[k].some((e) => re.test(e.msg));
  ck('검증 — 언제 이루는지 · 같은 id · 없는 변수 · 등급 · 난이도 값', bad((s) => { delete s.achievements.items[0].have; delete s.achievements.items[0].need; }, /언제 이루는지/) && bad((s) => { s.achievements.items[1].id = 'rich'; }, /둘이에요/) && bad((s) => { s.achievements.items[1].when = 'nope == 0'; }, /nope/) && bad((s) => { s.achievements.items[0].tier = 'platinum'; }, /bronze/) && bad((s) => { s.achievements.items[3].modes = ['지옥']; }, /지옥/), '');
  ck('검증 — 난이도 변수 없이 난이도 업적 · 값과 횟수를 같이 · 주사위 금지', bad((s) => { delete s.achievements.mode; }, /achievements\.mode/) && bad((s) => { s.achievements.items[0].count = 'sold'; }, /같이 못/) && bad((s) => { s.achievements.items[0].have = 'rand(1,6)'; }, /rand/), '');
  ck('검증 — 태블릿인데 업적 앱이 없으면 알린다', bad((s) => { s.party = { label: '태블릿', nav: 'apps', tabs: [{ id: 'a', label: '장부', template: '<b>{gold}</b>' }] }; }, /업적 앱/, 'warnings'), '');
}

// ── ② 이루기 — 전송 단계와 응답 단계 ──
{
  const a = turn(BOT, boot()); ck('아직 아무것도', got(a.st) === '' && !a.st.ach.now.length, J(a.st.ach));
  const b = turn(BOT, a.st, { out: { gold: 120 } }); ck('응답에서 오른 값 — 마지막 쪽에 뜬다', got(b.st) === 'rich' && J(b.st.ach.now) === J([{ id: 'rich', p: 1 }]), J(b.st.ach));
  ck('이룬 때와 난이도를 적는다', b.st.ach.got.rich.a === '3주차' && b.st.ach.got.rich.m === '보통' && b.st.ach.got.rich.t === 1, J(b.st.ach.got));
  const c = turn(BOT, b.st); ck('다음 글에는 안 뜨고 또 이루지도 않는다', !c.st.ach.now.length && got(c.st) === 'rich', J(c.st.ach));
  const d = turn(BOT, c.st, { arm: ['pay'] }); ck('액션이 이룬 것 — 첫 쪽에 뜬다', J(d.st.ach.now) === J([{ id: 'free', p: 0 }]), J(d.st.ach.now));
  ck('제 효과와 등급 보상을 한 번 낸다', d.st.vars.gold === 121 && d.st.vars.mood === 60, J(d.st.vars));
  ck('큰일은 그 전송에서 메인에게 한 줄', /\[큰일\] 빚을 다 갚았다\. 인물들이/.test(d.prompt) && !/업적 달성/.test(d.prompt), d.prompt);
  ck('작은 것은 안 알린다', !/큰일/.test(c.prompt), c.prompt);
  const e = turn(BOT, c.st, { out: { debt: 0 } }), f = turn(BOT, e.st); ck('응답에서 이룬 큰일은 다음 전송에서, 한 번만', !/큰일/.test(e.prompt) && /큰일/.test(f.prompt) && !/큰일/.test(turn(BOT, f.st).prompt), '');
  ck('보조에게는 안 간다', !/업적|큰일|우리 공장/.test(E.buildAuxPrompt(BOT, d.send.state, '글', '글')), '');
  const none = bot((s) => { s.achievements.tellFrom = 'none'; }); ck('인물에게 안 알리기로 하면', !/큰일/.test(turn(none, boot(none), { arm: ['pay'] }).prompt), '');
  const own = bot((s) => { s.achievements.items[1].tell = '{week}주 만에 공장을 되찾았다'; }); ck('알릴 글을 따로 적으면 그것이 간다', /\[큰일\] 3주 만에 공장을 되찾았다\. 인물/.test(turn(own, boot(own), { arm: ['pay'] }).prompt), '');
  ck('이벤트 원장에 남는다(진단이 본다)', b.o.firedEvents.includes('ach:rich'), J(b.o.firedEvents));
}

// ── ③ 셈 ──
{
  let st = boot(); const seen = [];
  for (const sold of [true, true, false, true, false, false, true]) { st = turn(BOT, st, { out: { sold } }).st; seen.push(st.ach.n.often || (st.ach.got.often ? '이룸' : 0)); }
  ck('새로 참이 된 때만 센다', J(seen) === J([1, 1, 1, 2, 2, 2, '이룸']) && !('often' in st.ach.n) && !('often' in st.ach.on), J(seen));
  const v = M.achView(BOT, turn(BOT, turn(BOT, boot(), { out: { sold: true } }).st, { out: { sold: false } }).st).items.find((x) => x.id === 'often'); ck('앱에 진행이 보인다', J(v.bar) === J({ have: 1, need: 3 }), J(v));
}

// ── ④ 난이도 ──
{
  const a = turn(BOT, boot(BOT, { hard: '어려움' }), { out: { gold: 200 } }).st; ck('그 난이도에서만 이룬다', got(a) === 'brave,rich' && a.ach.got.brave.m === '어려움', J(a.ach.got));
  const b = turn(BOT, boot(), { out: { gold: 200 } }).st; ck('다른 난이도에서는 안 이룬다 — 앱이 까닭을 안다', got(b) === 'rich' && M.achView(BOT, b).items.find((x) => x.id === 'brave').shut === true, J(M.achView(BOT, b).items[3]));
  // 한 채팅에서 끝까지 채울 수 있게 — 이 난이도에서 못 이루는 것은 전체 수에 안 넣는다 (v1.66.0)
  const vb = M.achView(BOT, b), va = M.achView(BOT, a), n0 = BOT.achievements.items.length;
  ck('전체 수 — 이 난이도에서 이룰 수 있는 것만', vb.total === n0 - 1 && va.total === n0 && vb.got === 1 && va.got === 2, J([vb.total, va.total, n0]));
  ck('다른 난이도 것은 진행 막대가 없다', vb.items.find((x) => x.id === 'brave').bar === null && !!M.achView(BOT, boot(BOT, { hard: '어려움' })).items.find((x) => x.id === 'brave').bar, '');
  const moved = JSON.parse(J(a)); moved.vars.hard = '보통'; ck('이룬 뒤 난이도가 바뀌어도 이룬 것은 센다', M.achView(BOT, moved).total === n0 && M.achView(BOT, moved).got === 2, '');
  const front = bot((s) => { s.achievements.items.splice(2, 0, s.achievements.items.splice(3, 1)[0]); }), fv = V.appHtml(M.achView(front, turn(front, boot(front), { out: { gold: 200 } }).st)), at = (id) => fv.indexOf(`data-acv-pick="${id}"`);
  ck('앱 — 맨 위와 묶음의 수, 다른 난이도 것은 묶음 끝에', fv.includes(`>1 / ${n0 - 1}</b>`) && fv.includes('가게<span>0 / 1 · 다른 난이도 1</span>') && at('often') > 0 && at('brave') > at('often'), fv.slice(0, 300));
  ck('앱 — 다 이룰 수 있는 난이도면 덧말이 없다', !V.appHtml(va).includes('다른 난이도'), '');
  const n = bot((s) => { s.achievements.items[2].modes = ['어려움']; }); ck('다른 난이도에서는 세지도 않는다', !turn(n, boot(n), { out: { sold: true } }).st.ach.n.often, '');
  const late = bot((s) => { delete s.achievements.mode; s.achievements.items.splice(3, 1); }), c = turn(late, boot(late), { out: { gold: 200 } }).st; ck('난이도 없는 봇은 난이도를 안 적는다', !('m' in c.ach.got.rich), J(c.ach.got));
}

// ── ⑤ 되돌리기 · 하던 채팅에 켜기 · 화면에서 이루기 ──
{
  const base = turn(BOT, boot()).st, a = turn(BOT, base, { out: { gold: 200 } }).st, b = turn(BOT, base, { out: { gold: 20 } }).st, c = turn(BOT, base, { out: { gold: 200 } }).st;
  ck('리롤 — 앞 상태에서 다시 서니 같이 되돌아가고, 다시 이루면 다시 뜬다', got(b) === '' && got(c) === got(a) && J(c.ach.now) === J(a.ach.now), '');
  const old = boot(bot((s) => { delete s.achievements; }), { gold: 500, debt: 0 }); old.meta.turn = 40; delete old.ach;
  const t = turn(BOT, old); ck('하던 채팅에 켜면 — 벌써 이룬 것은 조용히 채우고 한 장만', got(t.st) === 'free,rich' && !t.st.ach.now.length && t.st.ach.late === 2 && t.st.vars.mood === 50 && t.st.vars.gold === 500, J([t.st.ach, t.st.vars]));
  ck('그 한 장은 그 글에만', M.popsOf(BOT, t.st).late === 2 && !turn(BOT, t.st).st.ach.late && !/큰일/.test(t.prompt), '');
  ck('그 뒤로는 새로 이루면 뜬다', J(turn(BOT, t.st, { out: { gold: 0 } }).st.ach.now) === J([{ id: 'veil', p: 1 }]), '');
  const p = E.runInstant(BOT, base, 'earn').state, w = E.earn(BOT, p, 'panel'); ck('화면에서 이룬 것 — 기다리는 줄에 선다', w.length === 1 && J(p.ach.wait) === '["rich"]' && !p.ach.now.length, J(p.ach));
  const q = turn(BOT, p).st; ck('화면에 못 띄웠으면 다음 글의 첫 쪽에', J(q.ach.now) === J([{ id: 'rich', p: 0 }]) && !q.ach.wait.length, J(q.ach));
  const shown = M.takeWait(BOT, p); ck('화면에 띄웠으면 다음 글에는 안 뜬다', shown.list[0].id === 'rich' && !turn(BOT, p).st.ach.now.length, '');
  const rw = bot((s) => { s.checkpoint = { keep: [] }; s.vars.push({ id: 'dead', label: '죽음', type: 'bool', init: false }); s.rules = { onTurn: [], events: [{ id: 'save', once: true, when: 'true', effects: [{ checkpoint: 'save' }] }, { id: 'die', when: 'dead', effects: [{ checkpoint: 'load' }] }] }; s.achievements.items.push({ id: 'died', name: '첫 죽음', tier: 'bronze', when: 'dead' }); });
  const r1 = turn(rw, boot(rw)).st, r2 = turn(rw, r1, { out: { dead: true } }).st; ck('되감겨도 업적은 남는다 — 되감기 전에 본다', r2.vars.dead === false && got(r2) === 'died', J([r2.vars.dead, r2.ach.got]));
  const boom = bot((s) => { s.achievements.items[0].have = 'hard'; s.achievements.items[0].need = '"가"'; }); let ok = true; try { turn(boom, boot(boom), { out: { debt: 0 } }); } catch { ok = false; } ck('한 업적의 식이 틀려도 나머지는 돈다', ok, '');
}

// ── ⑥ 다른 채팅 기록 · 앱 ──
{
  const st = turn(BOT, boot(), { out: { gold: 200 } }).st, b1 = M.noteBook(BOT, st, {}, 'A');
  ck('책에 적는다 — 언제 · 난이도 · 어느 채팅', J(b1) === J({ rich: { a: '3주차', m: ['보통'], c: 'A' } }) && M.noteBook(BOT, st, b1, 'A') === null, J(b1));
  const hard = turn(BOT, boot(BOT, { hard: '어려움' }), { out: { gold: 200 } }).st, b2 = M.noteBook(BOT, hard, b1, 'B'); ck('다른 난이도로 또 이루면 난이도가 쌓인다', J(b2.rich.m) === J(['보통', '어려움']) && b2.brave.c === 'B', J(b2));
  const fresh = boot(), by = (v, id) => v.items.find((x) => x.id === id);
  ck('새 채팅 — 다른 채팅에서 이룬 것은 흐리게', by(M.achView(BOT, fresh, b2, 'C'), 'rich').state === 'away' && M.achView(BOT, fresh, b2, 'C').got === 0, '');
  ck('이 채팅에서 이뤘다 되돌린 것은 안 세운다', by(M.achView(BOT, fresh, b1, 'A'), 'rich').state === 'none', '');
  ck('안 남기기로 하면 책도 안 쓴다', M.noteBook(bot((s) => { s.achievements.keep = false; }), st, {}, 'A') === null, '');
  const veil = by(M.achView(BOT, fresh), 'veil'); ck('숨은 것은 이름 대신 힌트', veil.name === '???' && veil.desc === '바닥' && !J(veil).includes('비밀') && !J(veil).includes('돈이 없다'), J(veil));
  const html = V.appHtml(M.achView(BOT, st, b2, 'A'), { pick: 'rich', fresh: ['rich'] }); ck('앱 — 새로 · 언제 · 난이도 · 진행이 보인다', /새로/.test(html) && /3주차에 이뤘어요/.test(html) && /보통 난이도/.test(html) && /다른 채팅: 어려움 난이도/.test(html) && /1 \/ 4/.test(html) && /어려움 난이도/.test(html), html.slice(0, 300));
  const wild = bot((s) => { s.achievements.items[0].name = '<img src=x onerror=1>'; s.achievements.items[0].group = '"><b>'; }); ck('제작자 글은 태그가 못 된다', ((x) => !/<img/.test(x) && x.includes('data-acv-group="&quot;&gt;&lt;b&gt;"'))(V.appHtml(M.achView(wild, boot(wild)), { pick: 'rich' })), '');
}

// ── ⑦ 글에 얹는 조각 ──
{
  const text = '"하나."\n\n서술.\n\n"둘."', VB = (f) => bot((s) => { s.vn = { on: true }; if (f) f(s); });
  const draw = (s, st, o = {}) => vn.renderVnMessage(text, { cfg: vn.vnConfig(s), packs: [], n: 1, assetSet: new Set(), picks: new Map(), startWords: null, endWords: { place: '', time: '', weather: '' }, startPlace: null, endPlace: '', prevChars: [], statusHtml: '', statusTop: false, buttons: [], fsOk: true, fs: null, ...(o.none ? {} : { ach: { pops: M.popsOf(s, st), done: null, playing: null, wall: [], ...o } }) });
  const body = (h) => h.replace(/<style>[\s\S]*?<\/style>/g, '');
  const s = VB(), st = turn(s, boot(s), { arm: ['pay'], out: { gold: 200 } }).st, r = draw(s, st), h = body(r.html);
  ck('첫 쪽의 큰 것 · 마지막 쪽의 작은 것 — 번호와 자리', J(r.shows.map((x) => [x.n, x.k, x.r, x.snd])) === J([[0, 'achb', 0, 'press'], [1, 'ach', r.pages.length - 1, 'plate']]) && /cfx-w-0 sim-cast-new sim-cast-r-0/.test(h), J(r.shows));
  ck('style 속성에 --변수가 없다', !/style="[^"]*--/.test(h), '');
  ck('본 것은 다시 안 싣는다', !/cfx-w-0/.test(body(draw(s, st, { done: new Set([0]) }).html)) && /cfx-w-1/.test(body(draw(s, st, { done: new Set([0]) }).html)), '');
  const quiet = draw(s, st, { none: true }); ck('지난 글에는 한 글자도 없다', !/acv|cfx/.test(quiet.html) && !quiet.shows, '');
  const css = [...V.messageRules(), ...V.stripRules()]; ck('CSS — 괄호 짝 · 꺾쇠 없음 · 한 줄', css.every((t) => [...t].reduce((d, c) => d + (c === '{') - (c === '}'), 0) === 0 && !/[<\n]|undefined|NaN/.test(t)), '');
  const many = VB((x) => { x.achievements.items = Array.from({ length: 6 }, (_, i) => ({ id: `a${i}`, name: `업적${i}`, tier: 'bronze', when: 'gold >= 100' })); }), m = body(draw(many, turn(many, boot(many), { out: { gold: 200 } }).st).html); ck('한꺼번에 여럿 — 셋까지 쌓고 나머지는 수로', (m.match(/acv-pl /g) || []).length === 3 && /그리고 3개 더/.test(m), '');
  const big = VB((x) => { x.achievements.items = Array.from({ length: 4 }, (_, i) => ({ id: `a${i}`, name: `업적${i}`, tier: 'gold', when: 'gold >= 100' })); }), bs = draw(big, turn(big, boot(big), { out: { gold: 200 } }).st).shows; ck('큰 것은 한 글에 둘까지, 나머지는 작은 알림으로 먼저', J(bs.map((x) => x.k)) === J(['ach', 'achb', 'achb']), J(bs));
  const mix = VB((x) => { x.achievements.items = ['top', 'gold', 'gold', 'top'].map((tier, i) => ({ id: `a${i}`, name: `업적${i}`, tier, when: 'gold >= 100' })); }), fr = V.framesOf(M.popsOf(mix, turn(mix, boot(mix), { out: { gold: 200 } }).st)).map((f) => f.k + (f.html.match(/업적\d/g) || []).filter((x, i, l) => l.indexOf(x) === i).map((x) => x.at(-1)).join('')); ck('큰 자리는 귀한 등급부터 (v1.66.0) — 순서는 목록대로', J(fr) === J(['ach12', 'achb0', 'achb3']), J(fr));
  for (const [k, v, re] of [['small', 'led', /acv-led/], ['small', 'slip', /acv-slip/], ['big', 'wall', /acv-wall/]]) { const z = VB((x) => { x.achievements[k] = v; }), zs = turn(z, boot(z), { arm: ['pay'], out: { gold: 200 } }).st; ck(`${k}: ${v}`, re.test(body(draw(z, zs, { wall: [{ icon: '🚚', name: '첫 출하', tier: 0, got: true }] }).html)), ''); }
  const wild = VB((x) => { x.achievements.items[0].name = '<b>굵게</b>{{user}}**'; }); ck('이름은 태그도 매크로도 안 된다', !/<b>굵게|\{\{user/.test(body(draw(wild, turn(wild, boot(wild), { out: { gold: 200 } }).st).html)), '');
  const strip = V.stripHtml(M.popsOf(BOT, st), true); ck('VN이 아닌 봇의 한 줄 — 귀한 것이 앞', strip.indexOf('우리 공장') < strip.indexOf('부자') && !/\n/.test(strip), strip);
  ck('소리 — 다섯 다 나고 찢어지지 않는다', ['plate', 'led', 'slip', 'press', 'wall'].every((k) => { const b = W.render(k), d = new DataView(b.buffer); let top = 0; for (let i = 44; i < b.length; i += 2) top = Math.max(top, Math.abs(d.getInt16(i, true))); return top > 3000 && top < 32767; }), '');
}

const bad = R.filter((x) => !x[0]);
for (const [ok, n, x] of R) console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : ` → ${String(x).slice(0, 700)}`}`);
console.log(`test-achieve: ${R.length - bad.length} passed, ${bad.length} failed`);
process.exit(bad.length ? 1 : 0);
