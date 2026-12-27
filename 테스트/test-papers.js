const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.64.0 🧾 결과 종이 — 언제 나오나 · 누르기 전 값(was_) · 굳는 글 · 연달아 누르기 · 되돌리기 · 글에 얹는 조각. 계획: docs/plans/2026-12-26-결과-종이.md
// 화면은 test-papers-ui.js가 진짜 크롬으로 본다.
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC, E = SC.require('engine'), M = SC.require('papers'), V = SC.require('paperview'), vn = SC.require('vn'), W = SC.require('castsound'), { validateSchema } = SC.require('validate'), ED = SC.require('editor');
const R = [], ck = (n, ok, x = '') => R.push([!!ok, n, x]), J = JSON.stringify, clone = (x) => JSON.parse(J(x));

const BOT = {
  simcore: '0.1', meta: { name: '종이 시험' },
  vars: [['gold', 10], ['milk', 5], ['debt', 100], ['fame', 9]].map(([id, init]) => ({ id, label: id, type: 'int', init, min: -99999, max: 99999 })).concat([{ id: 'in_b', label: '비', type: 'bool', init: false }]),
  derived: [{ id: 'bonus', label: '웃돈', expr: 'fame >= 10 ? 50 : 20' }, { id: 'net', label: '순이익', expr: 'gold - 100' }],
  actions: [
    { id: 'sell', label: '팔기', instant: true, mode: 'oneshot', effects: [{ set: 'gold', expr: 'gold + milk * 300 + bonus' }, { set: 'fame', expr: 'fame + 1' }, { set: 'milk', expr: '0' }] },
    { id: 'pay', label: '갚기', instant: true, mode: 'oneshot', effects: [{ set: 'debt', expr: 'max(0, debt - 60)' }] },
    { id: 'gift', label: '선물', mode: 'oneshot', effects: [{ set: 'gold', expr: 'gold - 3' }] },
  ],
  papers: { on: true, maker: '우유 가게', items: [
    { id: 'bill', look: 'receipt', after: ['sell'], sub: '웃돈 {was_bonus} → {bonus}', rows: [{ line: true }, { label: '우유', value: '{was_milk}병' }, { label: '안 보임', value: '0', when: 'gold < 0' }, { line: true }, { line: true }, { label: '번 돈', value: '{gold - was_gold}원' }, { line: true }], total: { label: '지금', value: '{gold}원' },
      bars: [{ label: '전', have: 'was_net' }, { label: '후', have: 'net', show: '{net}' }], stamp: [{ when: 'gold < was_gold', text: '적자', tone: 'blue' }, { text: '흑자' }], badge: [{ when: 'gold >= 1000', text: '큰돈' }] },
    { id: 'done', look: 'cert', after: ['pay'], when: 'debt == 0', title: '완납 증명서', text: '갚음', amount: '100000원', more: '끝', sign: '은행', seal: '채무 말소', stamp: [{ text: '완납' }], old: { title: '차용증', amount: '100원' }, photo: { note: '우리', bg: 'room', max: 2, people: [{ img: 'ann.smile.1', x: 51, y: 20, by: '1' }, { img: 'bea.smile.1', when: 'in_b', by: '9' }, { img: 'cat.smile.1', by: '5' }] } },
    { id: 'poor', look: 'memo', when: 'gold < 10', title: '빈 지갑', gauge: { have: 'gold', need: '10' } },
    { id: 'thanks', look: 'box', after: ['gift'], title: '선물', icon: '🎁', stamp: [{ text: '배송' }] },
  ] },
};
const bot = (f) => { const s = clone(BOT); if (f) f(s); return s; };
const boot = (s = BOT, vars = {}) => { const t = E.initState(s); t.meta.setupDone = true; Object.assign(t.vars, vars); return E.reconcileState(s, t); };
const turn = (s, st, { arm = [], out = {} } = {}) => { const a = clone(st); for (const id of arm) a.meta.armed[id] = true; const send = E.sendPhase(s, a, { rng: () => 0.5 }), mid = clone(send.state); Object.assign(mid.vars, out); const o = E.outputPhase(s, mid, {}, {}, { rng: () => 0.5 }); return { send, prompt: send.promptBlock, st: o.state }; };
const tap = (s, st, id) => E.runInstant(s, st, id).state;

// ── ① 옵트인 · 검증 ──
{
  const off = bot((s) => { delete s.papers; }), t = turn(off, boot(off)), on = turn(BOT, boot());
  ck('안 적은 봇 — 상태에 없고, 켠 봇과 프롬프트가 같다', !('papers' in t.st) && t.prompt === on.prompt, J(Object.keys(t.st)));
  ck('끈 봇도 같다', !('papers' in boot(bot((s) => { s.papers.on = false; }))), '');
  const v = validateSchema(bot()); ck('본보기 — 오류 0 · 경고 0', !v.errors.length && !v.warnings.length, J(v));
  const bad = (f, re, k = 'errors') => validateSchema(bot(f))[k].some((e) => re.test(e.msg));
  ck('검증 — 언제 나오는지 · 같은 id · 없는 액션 · 없는 변수 · 모양', bad((s) => { delete s.papers.items[0].after; }, /언제 나오는지/) && bad((s) => { s.papers.items[1].id = 'bill'; }, /둘이에요/) && bad((s) => { s.papers.items[0].after = ['nope']; }, /액션이 없/) && bad((s) => { s.papers.items[0].sub = '{nope}'; }, /nope/) && bad((s) => { s.papers.items[0].look = 'poster'; }, /look은/), '');
  ck('검증 — was_는 단추 뒤의 종이에서만', bad((s) => { s.papers.items[2].when = 'was_gold > 3'; }, /was_gold/) && !validateSchema(bot((s) => { s.papers.items[0].when = 'was_gold > 3'; })).errors.length, '');
  ck('검증 — 주사위 금지 · 증명서만의 칸 · 눈 자리', bad((s) => { s.papers.items[0].when = 'rand(1,6) > 3'; }, /rand/) && bad((s) => { s.papers.items[0].seal = 'x'; }, /증명서/, 'warnings') && bad((s) => { s.papers.items[1].photo.people[0].x = 140; }, /0~100/), '');
  ck('변수 없이도 켜진 절로 센다', SC.require('validate').activeSections({ papers: { on: true, items: [] } }).includes('결과 종이'), '');
}
// ── ② 단추 뒤 ──
{
  const a = tap(BOT, boot(), 'sell'), d = a.papers.wait[0];
  ck('누르면 나온다 — 제목이 없으면 가게 이름', a.papers.wait.length === 1 && d.id === 'bill' && d.look === 'receipt' && d.title === '우유 가게', J(d));
  ck('누르기 전 값 — 변수도 파생값도', d.sub === '웃돈 20 → 50' && d.rows[0][1] === '5병' && d.bars[0][1] === -90, J(d));
  ck('처리한 뒤의 값 · 네 자리부터 쉼표', d.total[1] === '1,530원' && d.rows[2][1] === '1,520원' && d.bars[1][2] === '1,430' && d.bars[0][2] === '-90', J(d));
  ck('조건이 안 맞는 줄은 빠지고, 겹친 점선 · 처음과 끝의 점선은 없다', J(d.rows) === J([['우유', '5병'], 0, ['번 돈', '1,520원']]), J(d.rows));
  ck('도장은 맞는 첫 것 · 금딱지는 조건이 맞을 때만', J(d.stamp) === J(['흑자', 0]) && d.badge === '큰돈' && !('badge' in tap(BOT, boot(BOT, { milk: 1 }), 'sell').papers.wait[0]), J(d));
  const b = tap(BOT, a, 'sell'); ck('연달아 누르면 마지막 것만', b.papers.wait.length === 1 && b.papers.wait[0].rows[0][1] === '0병', J(b.papers.wait));
  ck('글은 그때 값으로 굳는다', (() => { const s = clone(a); s.vars.gold = 1; return E.reconcileState(BOT, s).papers.wait[0].total[1] === '1,530원'; })(), '');
  ck('효과 · 원래 상태는 그대로', a.vars.gold === 1530 && a.vars.milk === 0 && !boot().papers.wait.length, '');
  const p1 = tap(BOT, boot(), 'pay'), p2 = tap(BOT, p1, 'pay'), c = p2.papers.wait[0]; ck('조건이 붙은 것은 맞을 때만', !p1.papers.wait.length && c.id === 'done', J([p1.papers, p2.papers]));
  ck('증명서 — 찢길 종이 · 금액 · 봉랍, 사진은 있는 사람만 앞세울 순서대로', c.old.title === '차용증' && c.amount === '100,000원' && c.seal === '채무 말소' && J(c.photo.people.map((x) => x[0])) === J(['cat.smile.1', 'ann.smile.1']) && c.photo.people[1][1] === 51, J(c));
  ck('같이 사는 사람이 바뀌면 사진도', J(tap(BOT, boot(BOT, { in_b: true, debt: 1 }), 'pay').papers.wait[0].photo.people.map((x) => x[0])) === J(['bea.smile.1', 'cat.smile.1']), '');
  const broke = bot((s) => { s.papers.items[0].total.value = '{gold / 0 > nope}'; }), z = E.runInstant(broke, boot(broke), 'sell'); ck('글이 틀려도 단추의 효과는 난다', z.done && z.state.vars.gold === 1530, J(z.state.meta.exprFails));
}
// ── ③ 조건이 새로 참이 될 때 ──
{
  const a = turn(BOT, boot(BOT, { gold: 5 })); ck('막 켰을 때 벌써 참인 것은 안 나온다', !a.st.papers.now.length && !a.st.papers.wait.length && a.st.papers.on.poor === 1, J(a.st.papers));
  const b = turn(BOT, boot(), { out: { gold: 4 } }); ck('응답에서 새로 참 — 마지막 쪽에', b.st.papers.now.length === 1 && b.st.papers.now[0].p === 1 && b.st.papers.now[0].id === 'poor', J(b.st.papers));
  const c = turn(BOT, b.st); ck('계속 참이면 또 안 나온다 — 앞 글의 것은 걷힌다', !c.st.papers.now.length, J(c.st.papers));
  const d = turn(BOT, turn(BOT, c.st, { out: { gold: 50 } }).st, { out: { gold: 1 } }); ck('풀렸다 다시 참이면 또 나온다', d.st.papers.now.length === 1, J(d.st.papers));
  const p = boot(); E.earn(BOT, p, 'panel'); p.vars.gold = 2; E.earn(BOT, p, 'panel'); ck('화면에서 고친 값으로도', p.papers.wait.length === 1 && p.papers.wait[0].gauge[0] === 2, J(p.papers));
}
// ── ④ 어디에 뜨나 ──
{
  const g = turn(BOT, boot(), { arm: ['gift'] }); ck('걸어 두고 보내는 단추 — 첫 쪽에', g.st.papers.now.find((x) => x.id === 'thanks')?.p === 0, J(g.st.papers));
  const w = tap(BOT, boot(), 'sell'), t = clone(w), took = M.takePapers(BOT, t); ck('화면에서 띄우려고 꺼내면 다음 글에는 없다', took.list.length === 1 && !t.papers.wait.length && !turn(BOT, t).st.papers.now.length, '');
  const n = turn(BOT, w); ck('못 띄운 것은 다음 글 첫 쪽에', n.st.papers.now[0]?.id === 'bill' && n.st.papers.now[0].p === 0 && !n.st.papers.wait.length, J(n.st.papers));
  ck('리롤 — 같은 데서 다시 하면 같은 종이', J(turn(BOT, w).st.papers) === J(n.st.papers), '');
  ck('상태에 남는 크기 — 한 장에 1KB 안쪽', J(n.st.papers).length < 1024, String(J(n.st.papers).length));
}
// ── ⑥ 사진 (v1.68.0) ──
{
  const S = bot((s) => { s.papers.items.push({ id: 'trip', look: 'photo', after: ['gift'], title: '{gold}번 부두', sub: '벨과', note: '바람이 셌다', photo: { bg: '{gold > 0 ? "room" : ""}', people: [{ img: 'ann.smile.1', x: 50, y: 20, when: 'gold > 999999' }, { img: 'cat.smile.1', x: 48, y: 21 }] } }); }), v = validateSchema(S), w = (f, re, k = 'errors') => validateSchema(bot((s) => { s.papers.items = [f]; }))[k].some((e) => re.test(e.msg));
  const d = turn(S, boot(S), { arm: ['gift'] }).st.papers.now.find((x) => x.id === 'trip'), html = V.showHtml(d, { pic: (n) => `{{raw::${n}}}` });
  ck('사진 — 배경은 식으로 고르고, 조건이 맞는 사람만', !v.errors.length && !v.warnings.some((x) => /trip|사진/.test(x.path + x.msg)) && d.photo.bg === 'room' && d.photo.people.length === 1 && d.photo.people[0][0] === 'cat.smile.1' && /번 부두$/.test(d.title), J([v.errors, d]));
  ck('사진 — 배경 · 얼굴 · 글 셋이 다 실리고 제 소리가 있다', html.includes('{{raw::room}}') && html.includes('{{raw::cat.smile.1}}') && ['번 부두', '벨과', '바람이 셌다'].every((x) => html.includes(x)) && V.framesOf({ cfg: M.paperConfig(S), list: [{ ...d, p: 0 }] }, {})[0].snd === 'snap' && W.render('snap').length > 5000, html.slice(0, 300));
  ck('사진 — 배경만 있어도 나온다, photo가 없으면 오류', turn(bot((s) => { s.papers.items = [{ id: 'q', look: 'photo', after: ['gift'], title: '빈 방', photo: { bg: 'room', people: [{ img: 'ann.smile.1', when: 'gold > 999999' }] } }]; }), boot(), { arm: ['gift'] }).st.papers.now[0]?.photo?.bg === 'room' && w({ id: 'q', look: 'photo', after: ['gift'], title: '가' }, /photo가 있어야/), '');
  const all = V.messageRules({}).join(''), lean = V.messageRules({ photo: false }).join(''); ck('사진의 CSS는 사진이 뜰 때만', all.includes('.ppr-pl{') && !/ppr-p(?:l|f|t|d|n|dk)\b|ppr-pv/.test(lean) && lean.includes('.ppr-pho') && lean.length < all.length, String(all.length - lean.length));
}
// ── ⑤ 그림 ──
{
  const pops = (l) => ({ cfg: M.paperConfig(BOT), list: l }), d = tap(BOT, boot(), 'sell').papers.wait[0], c = tap(BOT, boot(BOT, { debt: 1 }), 'pay').papers.wait[0], all = [{ ...d, p: 0 }, { ...c, p: 1 }];
  const P = V.popsHtml(pops(all), { pages: 3, from: 2, pic: (n) => (n === 'room' ? '' : `{{raw::${n}}}`) });
  ck('글에 얹기 — 번호를 이어 매기고 첫 쪽 · 마지막 쪽', J(P.shows.map((x) => [x.n, x.r, x.k])) === J([[2, 0, 'ppr'], [3, 2, 'ppr']]) && P.html.includes('cfx-cue-2') && P.html.includes('sim-cast-r-2'), J(P.shows));
  ck('저절로 걷힌다 — 누르면 걷히는 때가 그 안에', P.shows.every((x) => x.ms > 0 && x.lock < x.ms) && P.html.split('ppr-auto').length === 3, '');
  ck('없는 배경 그림은 빼고 사람은 남는다', !P.html.includes('ppr-bg') && P.html.includes('{{raw::cat.smile.1}}'), '');
  const H = V.framesOf(pops(all), { hold: true, pic: () => '' }); ck('태블릿 — 누를 때까지 남는다. 그림을 못 읽으면 사진만 빠진다', H.every((f) => f.ms === 0 && f.lock === Infinity) && !H[1].html.includes('ppr-pho') && !H[0].html.includes('ppr-auto'), '');
  const m = V.framesOf(pops([{ id: 'x', look: 'memo', title: '쪽지', p: 0 }, { id: 'y', look: 'box', title: '상자', badge: '승급', p: 0 }]), { hold: true }); ck('쪽지는 화면을 안 막고, 상자는 저절로 실려 나간다', m[0].lock === 0 && m[0].ms > 0 && m[1].ms > 6000 && Number.isFinite(m[1].lock), J(m.map((f) => [f.ms, f.lock])));
  const evil = V.showHtml({ id: 'e', look: 'receipt', title: '<img src=x onerror=1>', rows: [['<b>', '{{raw::x}}']], stamp: ['"><i>', 0], note: '&' }); ck('글자는 글자로만', !/<img|<b>x|\{\{raw/.test(evil) && evil.includes('&lt;img'), evil.slice(0, 300));
  ck('소리 — 모양마다 있고 카드에 없어도 난다', [...H, ...m].every((f) => (W.render(f.snd)?.length || 0) > 5000), J([...H, ...m].map((f) => f.snd)));
  const css = [...V.showRules(), ...V.messageRules(), ...V.stripRules()]; ck('규칙마다 괄호가 맞는다', css.every((x) => x.split('{').length === x.split('}').length), css.find((x) => x.split('{').length !== x.split('}').length));
  const used = [...new Set((V.showRules().join('').match(/animation(?:-name)?:[^;}]*/g) || []).join(' ').match(/ppr-[\w-]+/g))], made = new Set((V.showRules().join('').match(/@keyframes ([\w-]+)/g) || []).map((x) => x.slice(11))); ck('쓰는 움직임이 다 있다', used.every((x) => made.has(x)), used.filter((x) => !made.has(x)).join());
  const strip = V.stripHtml(pops(all)); ck('VN이 아닌 봇 — 종이를 그대로', strip.includes('흑자') && strip.includes('완납') && !/ppr-slot|ppr-half/.test(strip), '');
  const S = bot((s) => { s.vn = { on: true }; s.assets = { by: 'main', packs: [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'w', values: ['ann'] }, { id: 'e', values: ['smile'] }] }] }; });
  const draw = (papers) => vn.renderVnMessage('<img="ann.smile">\n\n글', { cfg: vn.vnConfig(S), n: 1, packs: S.assets.packs, picks: new Map(), assetSet: null, prevChars: [], buttons: [], statusHtml: '', at: () => 0, ...(papers ? { papers } : {}) });
  const plain = draw(null), full = draw({ pops: pops([{ ...d, p: 0 }]), done: new Set(), playing: null }); ck('메시지 — 뜰 때만 규칙과 종이가 실린다. 소리 단추도 있다', !plain.html.includes('ppr-') && full.html.includes('ppr-rc') && full.html.includes('@keyframes ppr-print') && full.shows.length === 1 && plain.html.includes('소리 켜짐'), '');
}
// ── ⑥ 편집기 ──
{
  const idx = ED.varReferenceIndex(BOT), at = (id) => (idx.get(id) || []).filter((x) => x.where === '결과 종이').length; ck('변수 쓰임 — was_로 읽는 것도', at('milk') > 0 && at('gold') > 0 && at('in_b') > 0, J([at('milk'), at('gold'), at('in_b')]));
  const plan = ED.planVarPurge(BOT, ['milk']); ck('종이가 읽는 변수는 먼저 고치게 막는다', J(plan).includes('결과 종이'), J(plan).slice(0, 300));
}

const bad = R.filter((x) => !x[0]);
for (const [ok, n, x] of R) console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : ` → ${String(x).slice(0, 700)}`}`);
console.log(`test-papers: ${R.length - bad.length} passed, ${bad.length} failed`);
process.exit(bad.length ? 1 : 0);
