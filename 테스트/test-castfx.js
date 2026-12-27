const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.62.0 🎆 라이브 후원 연출 — 추첨 · 단계 · 고정 이름 · 목표 · 영수증 · 소리의 규칙. 설계: docs/design-바이오로이드-라이브.md §10
// 화면은 test-castfx-ui.js가 진짜 크롬으로 본다.
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC, engine = SC.require('engine'), S = SC.require('stream'), V = SC.require('streamview'), F = SC.require('castfx'), W = SC.require('castsound'), vn = SC.require('vn'), { validateSchema } = SC.require('validate');
const R = [], ck = (n, ok, x = '') => R.push([!!ok, n, x]), J = JSON.stringify, clone = (x) => JSON.parse(J(x));

const BOT = {
  simcore: '0.1', meta: { name: '연출 시험' },
  vars: [{ id: 'on', label: '방송', type: 'bool', init: false }, { id: 'fund', label: '모은 돈', type: 'int', init: 40, min: 0, max: 99999 }, { id: 'got', label: '마지막 후원', type: 'int', init: 0, min: 0, max: 9999 }, { id: 'step', label: '목표 번호', type: 'int', init: 0, min: 0, max: 9 }, { id: 'coin', label: '코인', type: 'int', init: 5000, min: 0, max: 9999 }, { id: 'fame', label: '이름값', type: 'int', init: 10, min: 0, max: 100 }],
  actions: [{ id: 'go', label: '켜기', instant: true, mode: 'oneshot', when: 'not on', effects: [{ set: 'on', expr: 'true' }] }, { id: 'end', label: '끄기', instant: true, mode: 'oneshot', when: 'on', effects: [{ set: 'on', expr: 'false' }] }],
  assets: { by: 'main', packs: [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['ann', 'bea', 'cat'] }, { id: 'emo', values: ['calm', 'smile'] }] }] },
  vn: { on: true, names: { ann: '앤', bea: '비', cat: '캣' } },
  stream: {
    on: true, when: 'on', title: '저녁 방송', host: '앤', with: '비', topic: '질문 받기', viewers: '100 + fund', lines: [3, 5], guide: '반말.', actions: ['end'],
    gift: { chance: 100, table: [{ amount: 100 }], unit: 'cr', effects: [{ set: 'fund', expr: 'fund + gift' }] },
    send: { as: 'viewer', name: '새벽반', give: { var: 'coin', amounts: [100, 600], unit: 'cr', effects: [{ set: 'fund', expr: 'fund + gift' }] } },
    fx: { tiers: [50, 200, 500], smile: ['smile'], faces: [{ who: 'ann', x: 50, y: 20 }, { who: 'bea.smile', x: 44, y: 18 }], goal: { label: '{step == 0 ? "새 오븐" : "새 소파"}', have: 'fund', need: '300', unit: 'cr', effects: [{ set: 'fund', expr: '0' }, { set: 'step', expr: 'step + 1' }] } },
  },
};
const bot = (f) => { const s = clone(BOT); if (f) f(s); return s; };
const say = (...t) => t.map((x, i) => ({ who: `시청자${i}`, text: x })), GIFT = [{ who: '가', text: '안녕' }, { who: '농부', text: '힘내요', gift: true }, { who: '나', text: '오오' }];
const start = (s, vars = {}) => { const t = engine.initState(s); t.meta.setupDone = true; Object.assign(t.vars, { on: true, ...vars }); return t; };
const turn = (s, st, lines = GIFT, r = () => 0.5) => { const send = engine.sendPhase(s, st, { rng: r }), aux = engine.buildAuxPrompt(s, send.state, '글', '글'); return { send: J(send), aux, st: engine.outputPhase(s, send.state, {}, {}, { rng: r, stream: lines }).state }; };
/** 이 금액의 후원이 온 응답 */
const paid = (s, st, a, lines = GIFT) => { const t = clone(st); t.stream.next = a; return turn(s, t, lines).st; };

// ── ① 옵트인 · 검증 ──
{
  const v = validateSchema(BOT);
  ck('본보기 봇이 검증을 지난다 — 오류 0', !v.errors.length, J(v.errors));
  const old = bot((s) => { delete s.stream.fx; s.stream.gift = { when: 'got > 0', amount: 'got', effects: [{ set: 'got', expr: '0' }] }; }), a = turn(old, start(old, { got: 30 }));
  ck('fx를 안 적은 봇 — 상태에 새 칸이 없고 후원은 예전대로', !['show', 'next', 'bigs'].some((k) => k in a.st.stream) && !['no', 'pins', 'goal'].some((k) => k in a.st.stream.live) && a.st.stream.chat[1].a === 30, J(a.st.stream));
  const errs = (f) => validateSchema(bot(f)).errors.filter((e) => String(e.path).startsWith('$.stream')).length;
  const bad = [(s) => { s.stream.fx = 7; }, (s) => { s.stream.fx.power = 'loud'; }, (s) => { s.stream.fx.chat = 'neon'; }, (s) => { s.stream.fx.tiers = [200, 50]; }, (s) => { s.stream.fx.tiers = [1, 2, 3, 4]; }, (s) => { s.stream.fx.faces = [{ who: 'ann', x: 150, y: 2 }]; }, (s) => { s.stream.fx.goal.need = 'nope'; }, (s) => { delete s.stream.fx.goal.label; }, (s) => { s.stream.fx.goal.effects = [{ set: 'nope', expr: '1' }]; },
    (s) => { s.stream.fx.sounds = { boom: 'x' }; }, (s) => { s.stream.gift.table = []; }, (s) => { s.stream.gift.table = [{ amount: -1 }]; }, (s) => { s.stream.gift.table[0].when = 'nope'; }, (s) => { s.stream.gift.chance = 'nope'; }, (s) => { s.stream.fx.open = 1; }].map(errs);
  ck('틀린 설정 열다섯을 저마다 잡는다', bad.every(Boolean), J(bad));
  const warns = (f) => validateSchema(bot(f)).warnings.map((w) => w.path).filter((p) => p.startsWith('$.stream'));
  ck('빠뜨린 것은 경고 — 단계 금액 · 눈 자리 · 후원 자리', J([warns(), warns((s) => { delete s.stream.fx.tiers; }), warns((s) => { delete s.stream.fx.faces; }), warns((s) => { delete s.stream.gift; delete s.stream.send; })]) === J([[], ['$.stream.fx.tiers'], ['$.stream.fx.faces'], ['$.stream.fx']]), '');
  const refs = []; S.streamRefs(BOT.stream, { ex: (e, w) => e != null && refs.push([w, e]), tpl: (t, w) => t != null && refs.push([w, t]), set: (id, w) => refs.push([w, id]) });
  ck('변수 쓰임 — 목표와 추첨의 식도 센다', ['fund', '300', 'step'].every((x) => refs.some(([w, e]) => w === '방송 목표' && e === x)) && refs.some(([w, e]) => w === '시청자 후원' && e === 100), J(refs));
}

// ── ② 추첨 ──
{
  const one = turn(BOT, start(BOT));
  ck('켠 첫 응답에는 후원이 없고, 다음 것이 상태에 적힌다', !one.st.stream.chat.some((c) => c.a) && one.st.stream.next === 100, J(one.st.stream.next));
  const two = turn(BOT, one.st), again = turn(BOT, one.st, GIFT, () => 0.99);
  ck('다음 응답 — 메인 · 보조 · 채팅이 같은 금액을 안다', /100cr을\(를\) 후원/.test(two.send) && /100cr을\(를\) 후원/.test(two.aux) && two.st.stream.chat.find((c) => c.k === 'g').a === 100 && two.st.vars.fund === 140, '');
  ck('효과의 식에서 gift는 이번 금액 — 뽑힌 만큼 더해진다. 다른 자리에서는 모르는 이름이다', paid(BOT, one.st, 250).vars.fund === 290 && validateSchema(bot((s) => { s.stream.viewers = 'gift'; })).errors.length > 0, '');
  ck('리롤해도 같은 후원이다 — 난수가 달라져도', again.st.stream.chat.find((c) => c.k === 'g')?.a === 100, '');
  const T = bot((s) => { s.stream.gift = { chance: 'fame', table: [{ amount: 10, weight: 3 }, { amount: 50, weight: 1 }, { amount: 900, weight: 6, when: 'fame > 90' }], effects: [] }; });
  const draw = (vars) => { let n = 1; const r = () => (n = n * 16807 % 2147483647) / 2147483647, st = turn(T, start(T, vars)).st, got = {}; for (let i = 0; i < 1500; i++) { S.roll(T, st, r); const k = st.stream.next ?? 0; got[k] = (got[k] || 0) + 1; } return got; };
  const a = draw({ fame: 40 }), b = draw({ fame: 100 }), near = (x, y) => Math.abs((x || 0) / 1500 - y) < 0.05;
  ck('확률과 몫대로 뽑힌다 — 40%, 그 안에서 3 : 1. 조건이 안 맞는 줄은 안 나온다', near(a[0], 0.6) && near(a[10], 0.3) && near(a[50], 0.1) && !a[900], J(a));
  ck('조건이 맞으면 그 줄도 나온다', !b[0] && near(b[900], 0.6), J(b));
  const off = turn(BOT, engine.runInstant(BOT, two.st, 'end').state).st;
  ck('방송이 꺼지면 다음 후원도 지운다', off.stream.next === undefined && !off.stream.live, J(off.stream.next));
}

// ── ③ 단계 · 고정 이름 · 대박 번갈아 ──
{
  const fx = S.streamConfig(BOT).fx;
  ck('금액 → 단계', J([49, 50, 199, 200, 499, 500, 9999].map((a) => F.kindOf(fx, a))) === J(['s', 'm', 'm', 'l', 'l', 'x', 'x']) && F.kindOf({ tiers: [] }, 9999) === 's' && F.kindOf({ tiers: [10] }, 9999) === 'm', '');
  const P = bot((s) => { delete s.stream.fx.goal; }), one = turn(P, start(P)).st, pins = (st) => (st.stream.live.pins || []).map((p) => `${p.k}${Math.round(p.left * 100)}`);
  let st = paid(P, one, 60); const seen = [pins(st)];
  for (let i = 0; i < 3; i++) { st = paid(P, st, 0); seen.push(pins(st)); }
  ck('중간 후원은 그 응답과 다음 응답까지 걸린다', J(seen) === J([[], ['m50'], [], []]), J(seen));
  st = paid(P, paid(P, one, 700), 250); const both = [pins(st)]; for (let i = 0; i < 4; i++) { st = paid(P, st, 0); both.push(pins(st)); }
  ck('대박은 셋, 큰 후원은 둘 — 새것이 앞', J(both) === J([['x75'], ['l67', 'x50'], ['l33', 'x25'], [], []]), J(both));
  ck('작은 후원은 안 걸린다', J(pins(paid(P, paid(P, one, 10), 0))) === '[]', '');
  let b = one; const kinds = []; for (let i = 0; i < 4; i++) { b = paid(P, b, 500); kinds.push(b.stream.show.gifts.at(-1).b); }
  const nextDay = turn(P, engine.runInstant(P, turn(P, engine.runInstant(P, paid(P, one, 500), 'end').state).st, 'go').state).st;
  ck('대박은 찢기와 컷인이 번갈아 — 방송을 넘겨서도', J(kinds) === J(['tear', 'cut', 'tear', 'cut']) && paid(P, nextDay, 500).stream.show.gifts.at(-1).b === 'cut', J(kinds));
}

// ── ④ 목표 ──
{
  const one = turn(BOT, start(BOT)), g1 = one.st.stream.live.goal;
  ck('막대 — 이름 · 모은 만큼 · 채울 만큼', J(g1) === J({ label: '새 오븐', have: 40, need: 300, unit: 'cr', was: 40 }), J(g1));
  const two = turn(BOT, one.st), g2 = two.st.stream.live.goal;
  ck('후원이 오면 앞뒤 값을 같이 찍는다', g2.was === 40 && g2.have === 140 && !g2.hit && /오늘의 목표: 새 오븐 — 40 \/ 300cr/.test(two.send) && /아직 덜 찼다\(13%\)/.test(two.aux), J(g2));
  const s3 = clone(two.st); s3.vars.fund = 250; s3.stream.show.goal.have = 250; const hit = turn(BOT, s3), g3 = hit.st.stream.live.goal;
  ck('채운 응답 — 달성을 찍고 효과가 한 번 난다', g3.hit === 1 && g3.have === 350 && g3.label === '새 오븐' && hit.st.vars.fund === 0 && hit.st.vars.step === 1, J([g3, hit.st.vars]));
  ck('메인과 보조가 이번에 채운다는 것을 미리 안다', /목표 \\?"새 오븐\\?"을\(를\) 채운다/.test(hit.send) && /목표 "새 오븐"이\(가\) 채워진다/.test(hit.aux), '');
  const next = turn(BOT, hit.st);
  ck('다음 응답부터는 새 목표 — 또 달성하지 않는다', next.st.stream.live.goal.label === '새 소파' && next.st.stream.live.goal.was === 0 && next.st.stream.live.goal.have === 100 && !next.st.stream.live.goal.hit, J(next.st.stream.live.goal));
  const mine = engine.castSend(BOT, one.st, { name: '밤손님', body: '받아요', amount: 600 }), after = turn(BOT, mine.state);
  ck('내가 보낸 후원으로 차도 달성한다', mine.ok && after.st.stream.live.goal.hit === 1 && /채운다/.test(after.send), J(after.st.stream.live.goal));
  ck('내 후원도 기록에 든다 — 이번 응답의 것으로', after.st.stream.show.gifts.some((g) => g.w === '밤손님' && g.a === 600 && g.k === 'x' && g.t === 2), J(after.st.stream.show.gifts));
  const loop = bot((s) => { s.stream.fx.goal.effects = []; }), full = turn(loop, start(loop, { fund: 900 }));
  ck('처음부터 찬 목표는 달성으로 안 친다', !full.st.stream.live.goal.hit && !turn(loop, full.st).st.stream.live.goal.hit, '');
}

// ── ⑤ 영수증 ──
{
  const P = bot((s) => { delete s.stream.fx.goal; }), one = turn(P, start(P)).st, off = (st, s = P) => engine.runInstant(s, st, 'end').state, rep = (st, s = P) => S.reportOf(s, off(st, s));
  ck('방송 중에는 없다', S.reportOf(P, one) === null, '');
  const calm = rep(paid(P, one, 10)), good = rep(paid(P, one, 60)), grand = rep(paid(P, one, 500)), none = rep(one), sum = rep(paid(P, paid(P, one, 250), 60));
  ck('도장 — 조용한 밤 · 성황 · 대성황', J([none.stamp, calm.stamp, good.stamp, grand.stamp, sum.stamp]) === J(['calm', 'calm', 'good', 'grand', 'grand']), J([none, calm, good, grand, sum].map((x) => x.stamp)));
  ck('적히는 것 — 제목 · 사람 · 최고 시청자 · 채팅 수 · 후원', J([sum.title, sum.host, sum.with, sum.topic, sum.peak, sum.lines, sum.sum, sum.unit, sum.donors]) === J(['저녁 방송', '앤', '비', '질문 받기', 390, 9, 310, 'cr', [['농부', 310]]]), J(sum));
  const hitG = clone(turn(BOT, start(BOT)).st); hitG.vars.fund = 250; hitG.stream.show.goal.have = 250;
  const r = rep(turn(BOT, hitG).st, BOT), half = rep(turn(BOT, turn(BOT, start(BOT)).st).st, BOT);
  ck('목표 — 이뤘으면 달성, 아니면 얼마나 찼는지', r.goal.hit && r.goal.label === '새 오븐' && r.stamp === 'grand' && !half.goal.hit && half.goal.have === 140, J([r.goal, half.goal]));
  const ended = off(paid(P, one, 500)), t1 = turn(P, ended, null), t2 = turn(P, t1.st, null);
  ck('끝난 다음 전송에 한 번만 알려 준다', /방금 끝난 방송 .*후원 합계 500cr\(농부 500\)/.test(t1.send) && !/방금 끝난 방송/.test(t2.send), '');
  ck('방송 앱에는 다음 방송까지 남는다', S.panelView(P, t2.st).report?.sum === 500 && !S.panelView(P, turn(P, engine.runInstant(P, t2.st, 'go').state).st).report, '');
  const fresh = turn(P, engine.runInstant(P, t2.st, 'go').state).st.stream.show;
  ck('새 방송은 기록을 비우고 시작한다', fresh.no === 1 && !fresh.gifts.length && fresh.sum === 0, J(fresh));
  const early = turn(P, engine.castSend(P, engine.runInstant(P, t2.st, 'go').state, { body: '첫 후원', amount: 600 }).state).st.stream.show;
  ck('켜고 첫 응답 전에 보낸 후원은 새 방송의 것이다', early.no === 1 && early.sum === 600 && early.gifts.length === 1 && early.gifts[0].t === 1, J(early));
  const H = F.receiptHtml({ ...sum, title: '<b>{{user}}</b>' });
  ck('영수증의 글은 태그도 매크로도 안 된다', !/<b>\{|\{\{/.test(H) && H.includes('성황'), '');
  const noRc = bot((s) => { s.stream.fx.receipt = false; }); ck('영수증을 끈 봇은 없다', S.reportOf(noRc, engine.runInstant(noRc, turn(noRc, start(noRc)).st, 'end').state) === null, '');
}

// ── ⑥ 채팅이 늦게 온 글 ──
{
  const one = turn(BOT, start(BOT)).st, st = turn(BOT, one, null).st, g = st.stream.chat.find((c) => c.k === 'g');
  ck('채팅 없이 온 후원 — 이름 없이 서 있다', g.w === '익명' && g.y === 1, J(g));
  S.applyLines(BOT, st, GIFT);
  ck('늦게 온 채팅이 이름과 말을 채운다 — 후원은 한 번', g.w === '농부' && g.b === '힘내요' && !g.y && st.stream.chat.filter((c) => c.a).length === 1 && st.stream.chat.at(-1).b === '오오' && st.stream.show.gifts.at(-1).w === '농부', J(st.stream.chat));
}

// ── ⑦ HTML ──
{
  const tag = (w, e = 'calm') => `<img="${w}.${e}">\n\n"말."`, text = [tag('ann'), tag('bea'), tag('cat'), '서술.'].join('\n\n'), have = new Set(['ann.calm', 'ann.smile', 'bea.calm', 'bea.smile', 'cat.calm']);
  const draw = (s, st, o = {}, fs = null) => vn.renderVnMessage(text, { cfg: vn.vnConfig(s), packs: s.assets.packs, n: 1, assetSet: have, picks: new Map(), startWords: null, endWords: { place: '', time: '', weather: '' }, startPlace: null, endPlace: '', prevChars: [], statusHtml: '', statusTop: false, buttons: [], fsOk: true, fs, cast: { live: st.stream.live, chat: st.stream.chat, show: st.stream.show, play: true, tools: true, post: true, ...o } });
  const one = turn(BOT, start(BOT)).st, x = paid(BOT, one, 500), bodyOf = (h) => h.replace(/<style>[\s\S]*?<\/style>/g, '');
  const ng = bot((s) => { delete s.stream.fx.goal; }), r = draw(ng, paid(ng, turn(ng, start(ng)).st, 500)), H = bodyOf(r.html);
  ck('대박 — 눈 자리를 찍은 사람만 컷인에, 웃는 그림으로. 그림마다 다른 자리도 읽는다', J(r.shows.map((s) => s.k)) === J(['x']) && (H.match(/class="cl c\d/g) || []).length === 2 && H.includes('raw::ann.smile}}" style="left:26%') && H.includes('translate(-44%,-18%)'), J(r.shows));
  {   // 번호가 붙은 그림 (v1.62.1) — 카드에 있는 것은 ann.calm.1 꼴이다. 무대에는 늘 번호 붙은 이름이 선다
    const nums = ['ann.calm.1', 'ann.calm.2', 'ann.smile.1', 'ann.smile.2', 'ann.wave.hard.1', 'ann.wave.hard.2'], nb = bot((s) => { delete s.stream.fx.goal; s.stream.fx.faces = [{ who: 'ann.smile.2', x: 41, y: 17 }, { who: 'ann', x: 50, y: 20 }]; s.assets.packs.push({ id: 'act', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['ann'] }, { id: 'act', values: ['wave.hard'] }] }); });
    const nx = paid(nb, turn(nb, start(nb)).st, 500), A = require('../core/assets'), groups = new Map(A.variantGroups(nums).map((g) => [g.base, g.picks]));
    const cut = (name) => bodyOf(vn.renderVnMessage(`<img="${name}">\n\n"말."\n\n서술.`, { cfg: vn.vnConfig(nb), packs: nb.assets.packs, n: 1, assetSet: A.assetNameSet(nums), picks: groups, startWords: null, endWords: { place: '', time: '', weather: '' }, startPlace: null, endPlace: '', prevChars: [], statusHtml: '', statusTop: false, buttons: [], fsOk: true, fs: null, cast: { live: nx.stream.live, chat: nx.stream.chat, show: nx.stream.show, play: true, tools: true, post: true } }).html);
    const face = (h) => /class="cfx-fc"[^>]*raw::([^}]+)\}\}"[^>]*translate\(([^)]+)\)/.exec(h)?.slice(1).join(' ');
    for (const [name, why] of [['ann.calm', '번호 없이 부른 표정'], ['ann.calm.2', '번호까지 부른 표정'], ['ann.smile.1', '이미 웃는데 눈 자리를 안 찍은 그림'], ['ann.smile.2', '이미 웃고 눈 자리도 찍은 그림'], ['ann.wave.hard', '웃는 표정이 없는 다른 팩의 그림']]) ck(`컷인의 얼굴은 눈 자리를 찍은 웃는 그림 — ${why}`, face(cut(name)) === 'ann.smile.2 -41%,-17%', face(cut(name)));
  }
  ck('연출은 그 후원 줄과 같은 스위치를 단다', (() => { const line = /sim-cast-ln sim-cast-g cfx-gx( sim-cast-new[^"]*)"/.exec(H)?.[1], w = /cfx-w cfx-k-x cfx-w-0([^"]*)"/.exec(H)?.[1]; return !!line && line === w; })(), '');
  ck('style 속성에 --변수가 없다(리수가 거를 수 있다)', !/style="[^"]*--/.test(H), '');
  ck('본 연출은 다시 안 싣는다', !/cfx-w-0/.test(bodyOf(draw(BOT, x, { done: new Set([0]) }).html)), '');
  const old = draw(BOT, x, { play: false }), oh = old.html;
  ck('지난 글 — 연출도 그 CSS도 없다. 고정 이름과 목표 막대는 남는다', !old.shows && !/cfx-fxs"|cfx-tup/.test(oh) && /class="cfx-goal/.test(oh) && /class="cfx-pin cfx-px/.test(oh), '');
  const nf = bot((s) => { delete s.stream.fx.faces; }); ck('눈 자리가 없으면 대박도 띠로', draw(nf, x).shows[0].k === 'l', '');
  const film = clone(one); film.vars.fund = 250; film.stream.show.goal.have = 250; const both = draw(BOT, paid(BOT, film, 100)), rb = bot((s) => { s.stream.fx.goal.end = 'ribbon'; });
  ck('후원과 달성이 같이 온 글 — 차례대로 둘, 달성은 끝에서', J(both.shows.map((s) => [s.k, s.r])) === J([['m', 1], ['film', 3]]) || (both.shows.length === 2 && both.shows[1].k === 'film' && both.shows[1].r === both.pages.length - 1), J(both.shows.map((s) => [s.k, s.r])));
  ck('띠로 고른 봇은 띠로', draw(rb, paid(rb, film, 100)).shows.at(-1).k === 'ribbon', '');
  ck('켠 첫 글에는 막이 열린다 — 끄면 없다', draw(BOT, one).shows[0].k === 'open' && !draw(bot((s) => { s.stream.fx.open = false; }), one).shows.length, '');
  const plain = bot((s) => { delete s.stream.fx; }), css = (h) => [...h.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('');
  ck('fx를 안 적은 봇의 글과 CSS에는 연출이 한 글자도 없다', !/cfx|simcl/.test(draw(plain, turn(plain, start(plain)).st).html), '');
  ck('연출 CSS는 괄호 짝이 맞고 꺾쇠가 없다', [...F.baseRules({}), ...F.showRules()].every((t) => [...t].reduce((d, c) => d + (c === '{') - (c === '}'), 0) === 0 && !/[<\n]|undefined|NaN/.test(t)) && css(r.html).length > css(oh).length, '');
  const wild = clone(x); wild.stream.chat.find((c) => c.a).b = '<img src=x>{{user}}**굵게**'; ck('후원자의 말은 태그도 매크로도 안 된다', !/<img src=x>|\{\{user/.test(bodyOf(draw(BOT, wild).html)), '');
  const chats = ['plain', 'caption', 'glass', 'slant'].map((c) => bodyOf(draw(bot((s) => { s.stream.fx.chat = c; }), x).html)); ck('채팅 모양 넷 — 제 클래스. 구슬과 겉 상자는 새 모양에만', chats.every((h, i) => h.includes(`cfx-t-${['plain', 'caption', 'glass', 'slant'][i]}`) && /sim-cast-roll/.test(h) === i > 0 && /cfx-av/.test(h) === i > 0), '');
}

// ── ⑧ 소리 ──
{
  const info = W.KEYS.map((k) => { const b = W.render(k), d = new Int16Array(b.buffer, 44); let top = 0, end = 0; d.forEach((v, i) => { const a = Math.abs(v); if (a > top) top = a; if (a > 90) end = i; }); return [k, top / 32767, end / W.RATE, d.length / W.RATE, String.fromCharCode(...b.slice(0, 4))]; });
  ck('소리 스물다섯(후원 아홉 · 업적 다섯 · 결과 종이 아홉 · 관계 둘) — 들릴 만큼 나고 안 찢어진다', info.length === 25 && info.every(([, top, , , h]) => h === 'RIFF' && top > 0.1 && top < 0.7), J(info));
  ck('엔딩의 곡이 컷신이 끝날 때까지 이어진다', (() => { const f = info.find((x) => x[0] === 'film'); return f[2] > 11 && f[2] * 1000 < F.MS.film + 600; })(), J(info.find((x) => x[0] === 'film')));
  ck('같은 소리는 한 번만 만든다 · 모르는 이름은 null', W.dataUrl('s') === W.dataUrl('s') && W.dataUrl('s').startsWith('data:audio/wav;base64,UklGR') && W.dataUrl('constructor') === null, '');
}

for (const [ok, n, x] of R) if (!ok) console.log('✗', n, x ? `→ ${String(x).slice(0, 700)}` : '');
console.log(`test-castfx: ${R.filter((r) => r[0]).length} passed, ${R.filter((r) => !r[0]).length} failed`);
process.exit(R.every((r) => r[0]) ? 0 : 1);
