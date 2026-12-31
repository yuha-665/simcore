const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.42.0 🔴 라이브 방송 — 규칙 · 상태 · 프롬프트 · 무대 세 자리. 설계: docs/design-바이오로이드-라이브.md
// 화면은 test-stream-ui.js가 진짜 크롬으로 본다.
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC, engine = SC.require('engine'), S = SC.require('stream'), V = SC.require('streamview'), vn = SC.require('vn'), { validateSchema } = SC.require('validate'), { SimSession } = SC.require('session');
const R = [], ck = (n, ok, x = '') => R.push([!!ok, n, x]), J = JSON.stringify, clone = (x) => JSON.parse(J(x));

const BOT = {
  simcore: '0.1', meta: { name: '방송 시험' },
  vars: [
    { id: 'live_on', label: '방송', type: 'bool', init: false }, { id: 'coin', label: '코인', type: 'int', init: 1000, min: 0, max: 9999 }, { id: 'given', label: '후원 합계', type: 'int', init: 0, min: 0, max: 9999 },
    { id: 'love', label: '호감', type: 'int', init: 0, min: 0, max: 100 }, { id: 'tip', label: '오늘 후원', type: 'int', init: 0, min: 0, max: 999 }, { id: 'fans', label: '구독자', type: 'int', init: 340, min: 0, max: 99999 },
  ],
  actions: [{ id: 'go', label: '켜기', instant: true, mode: 'oneshot', when: 'not live_on', effects: [{ set: 'live_on', expr: 'true' }] }, { id: 'end', label: '끄기', instant: true, mode: 'oneshot', when: 'live_on', effects: [{ set: 'live_on', expr: 'false' }] }],
  updater: { allow: [{ id: 'love', maxGain: 3, maxLoss: 3 }] },
  assets: { by: 'main', packs: [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['ann', 'bea', 'cat', 'dan'] }, { id: 'emo', values: ['smile', 'sad'] }] }] },
  vn: { on: true, names: { ann: '앤', bea: '비', cat: '캣', dan: '댄' } },
  stream: {
    on: true, when: 'live_on', title: '저녁 방송', host: '앤', topic: '구독자 {fans}명 기념', sub: '구독 {fans}', viewers: 'fans * 0.4', lines: [3, 5], guide: '동네 사람들, 짧은 반말.', actions: ['end'],
    gift: { when: 'tip > 0', amount: 'tip', unit: '코인', effects: [{ set: 'coin', expr: 'coin + tip' }, { set: 'tip', expr: '0' }] },
    send: { as: 'viewer', name: '새벽반', give: { var: 'coin', amounts: [100, 500, 2000], unit: '코인', into: 'given', effects: [{ set: 'love', expr: 'love + 1' }] } },
  },
};
const rng = { rng: () => 0.5 };
const start = (vars = {}, s = BOT) => { const t = engine.initState(s); t.meta.setupDone = true; Object.assign(t.vars, vars); return t; };
const turn = (st, lines, s = BOT, extra = {}) => { const send = engine.sendPhase(s, st, rng); return { send, out: engine.outputPhase(s, send.state, {}, {}, { ...rng, stream: lines, ...extra }) }; };
const say = (...t) => t.map((x, i) => ({ who: `시청자${i}`, text: x }));
const bad = (f) => { const s = clone(BOT); f(s); return validateSchema(s).errors.map((e) => `${e.path} ${e.message}`); };

// ── ① 옵트인 · 검증 ──
{
  const off = clone(BOT); delete off.stream;
  const a = turn(start({}, off), say('안녕'), off);
  ck('안 적은 봇 — 상태에 stream이 없고 채팅이 와도 안 붙는다', !('stream' in a.out.state) && !/생방송/.test(J(a.send)), '');
  const quiet = turn(start(), say('안녕'));
  ck('적었지만 꺼 둔 턴 — 프롬프트에 방송 이야기가 없고 채팅도 안 받는다', !/방송/.test(J(quiet.send)) && !quiet.out.state.stream.live && !quiet.out.state.stream.chat.length && !/생방송/.test(engine.buildAuxPrompt(BOT, quiet.send.state, '글', '글')), '');
  const v = validateSchema(BOT);
  ck('본보기 봇이 검증을 지난다', v.ok !== false && !v.errors.length, v.errors.map((e) => `${e.path} ${e.message}`).join(' / '));
  const e = [bad((s) => { s.vn.on = false; }), bad((s) => { delete s.stream.when; }), bad((s) => { s.stream.when = 'nope > 1'; }), bad((s) => { s.stream.title = '{nope}'; }), bad((s) => { s.stream.lines = [9, 3]; }),
    bad((s) => { s.stream.send.give.var = 'nope'; }), bad((s) => { s.stream.send.give.var = 'live_on'; }), bad((s) => { s.stream.send.give.amounts = [0]; }), bad((s) => { s.stream.gift.effects[0].set = 'nope'; }), bad((s) => { s.stream.actions = ['nope']; }), bad((s) => { s.stream.send.as = 'boss'; })];
  ck('틀린 설정 열하나를 저마다 잡는다', e.every((x) => x.some((m) => m.startsWith('$.stream'))), e.map((x, i) => (x.some((m) => m.startsWith('$.stream')) ? '' : `${i}: ${x}`)).filter(Boolean).join(' | '));
}

// ── ② 한 방송의 흐름 ──
const on = engine.runInstant(BOT, start(), 'go').state;
const one = turn(on, say('왔다', '왔다', '일찍 켰네', '', '화면 좋다'));
{
  const p = J(one.send), st = one.out.state.stream;
  ck('켠 다음 전송 — 메인이 방송 중인 것 · 제목 · 진행 · 시청자 수 · 세 명까지를 안다', ['저녁 방송', '진행 앤', '시청자 136명', '3명까지', '방송을 막 켰다'].every((x) => p.includes(x)), '');
  const aux = engine.buildAuxPrompt(BOT, one.send.state, '글', '글');
  const extra = st => engine.auxRequest(BOT, st, '거리', '').cap - Math.max(400, engine.auxOutputBudget(BOT, st, '거리'));
  ck('생방송 채팅을 요청할 때만 700 가산', extra(on) === 700 && extra(start()) === 0);
  ck('보조에게 채팅 3~5줄과 말투를 시키고, 후원이 없다고 못 박는다', ['[생방송 채팅]', '3~5줄', '동네 사람들, 짧은 반말.', '후원이 없다', '"stream"'].every((x) => aux.includes(x)), aux.slice(-300));
  ck('응답에 머리가 찍힌다 — 제목 · 자막 · 시청자 수는 그때 값', J([st.live.title, st.live.host, st.live.topic, st.live.sub, st.live.viewers]) === J(['저녁 방송', '앤', '구독자 340명 기념', '구독 340', 136]), J(st.live));
  ck('같은 글과 빈 줄은 버리고 붙인다', J(st.chat.map((c) => c.b)) === J(['왔다', '일찍 켰네', '화면 좋다']) && st.chat.every((c) => c.k === 'c'), J(st.chat));
  const two = turn(one.out.state, say('1', '2', '3', '4', '5', '6', '7'));
  ck('한 번에 정한 수(5줄)까지만', two.out.state.stream.chat.length === 8 && two.out.state.stream.live.from === 4, `${two.out.state.stream.chat.length}`);
  ck('다음 전송엔 바로 앞 채팅이 실린다', /화면 좋다/.test(J(two.send)), '');
  let t = one.out.state;
  for (let i = 0; i < 20; i++) t = turn(t, say(...[1, 2, 3, 4, 5].map((k) => `말${i}-${k}`))).out.state;
  ck('채팅은 40줄까지만 남고 번호는 안 겹친다', t.stream.chat.length === 40 && new Set(t.stream.chat.map((c) => c.i)).size === 40 && t.stream.chat[39].b === '말19-5', `${t.stream.chat.length}`);
  const off = engine.runInstant(BOT, one.out.state, 'end').state;
  ck('끄기를 눌러도 이미 나온 글은 라이브 그대로 — 다음 응답부터 아니다', !!off.stream.live && !turn(off, say('뭐지')).out.state.stream.live, '');
  const again = turn(engine.runInstant(BOT, turn(off, []).out.state, 'go').state, say('두 번째 방송')).out.state.stream;
  ck('새로 켠 방송은 지난 방송의 채팅을 안 끌고 온다', J(again.chat.map((c) => c.b)) === J(['두 번째 방송']), J(again.chat.map((c) => c.b)));
  const r1 = turn(on, say('가')), r2 = turn(on, say('나', '다'));
  ck('리롤 — 같은 자리에서 다시 돌리면 채팅이 겹치지 않는다', r1.out.state.stream.chat.length === 1 && r2.out.state.stream.chat.length === 2, '');
  ck('보조가 아무것도 안 줘도 턴이 돈다 — 지난 채팅이 남는다', turn(one.out.state, null).out.state.stream.chat.length === 3 && !!turn(one.out.state, null).out.state.stream.live, '');
  ck('빨리 읽기용 요청 판정 — 켜져 있으면 보조를 부를 일이 있다', engine.auxHasWork({ ...BOT, updater: {}, assets: { by: 'main', packs: BOT.assets.packs } }, on) && !engine.auxHasWork({ ...BOT, updater: {} }, start()), '');
}

// ── ③ 보조 응답 읽기 ──
{
  const P = (x) => engine.parseAuxResponse(J(x));
  ck('응답의 stream을 꺼낸다 — 배열 · 겹포장 둘 다', P({ changes: {}, stream: say('a') }).stream.length === 1 && turn(on, P({ changes: {}, stream: { stream: say('a') } }).stream).out.state.stream.chat.length === 1, '');
  ck('stream만 온 응답도 형식 위반이 아니다', !!P({ stream: say('a') }), '');
  const odd = turn(on, [{ who: '새벽반', text: '내가 쓴 척' }, { name: '이름이아주아주아주아주긴사람', body: 'x'.repeat(200) }, '그냥 글', null, 7]).out.state.stream.chat;
  ck('내 이름을 단 줄은 버리고, 긴 이름과 글은 자르고, 글만 온 것은 익명으로', odd.length === 2 && [...odd[0].w].length === 12 && odd[0].b.length === 80 && odd[1].w === '익명', J(odd.map((c) => [c.w, c.b.length])));
}

// ── ④ 시청자 후원 — 금액은 시스템 ──
{
  const st = engine.runInstant(BOT, start({ tip: 30 }), 'go').state, g = turn(st, [{ who: '가', text: '하나' }, { who: '나', text: '잘 봤어요', gift: true }, { who: '다', text: '나도 후원', gift: true }]);
  const c = g.out.state.stream.chat;
  ck('후원 한 건 — 표를 단 첫 줄에만, 금액은 상태에서', J(c.map((x) => [x.k, x.a ?? 0])) === J([['c', 0], ['g', 30], ['c', 0]]) && c[1].u === '코인', J(c));
  ck('효과가 한 번 나고 다음 응답엔 없다', g.out.state.vars.coin === 1030 && g.out.state.vars.tip === 0 && !turn(g.out.state, say('x')).out.state.stream.chat.some((x) => x.k === 'g' && x.i >= 4), `${g.out.state.vars.coin}`);
  ck('메인과 보조가 같은 금액을 듣는다', /30코인을\(를\) 후원/.test(J(g.send)) && /30코인을\(를\) 후원/.test(engine.buildAuxPrompt(BOT, g.send.state, '글', '글')), '');
  const none = turn(st, null).out.state;
  ck('채팅이 안 와도 후원은 사라지지 않는다', none.stream.chat.length === 1 && none.stream.chat[0].a === 30 && none.vars.coin === 1030, J(none.stream.chat));
  ck('방송이 꺼져 있으면 후원 조건이 맞아도 아무 일 없다', turn(start({ tip: 30 }), say('x')).out.state.vars.tip === 30, '');
}

// ── ⑤ 내가 보내기 ──
{
  const base = one.out.state, send = (st, p) => engine.castSend(BOT, st, p);
  const a = send(base, { name: '밤손님', body: ' 신곡   불러 주세요 ', amount: 500 });
  ck('후원 — 돈이 빠지고 합계와 효과가 난다. 앞 상태는 그대로', a.ok && a.state.vars.coin === 500 && a.state.vars.given === 500 && a.state.vars.love === 1 && base.vars.coin === 1000 && base.stream.chat.length === 3, J(a.state.vars));
  ck('채팅에 바로 뜬다 — 이름과 다듬은 글', J(a.state.stream.chat.at(-1)) === J({ i: 4, k: 'me', w: '밤손님', b: '신곡 불러 주세요', a: 500, u: '코인', n: 1 }), J(a.state.stream.chat.at(-1)));
  const next = turn(a.state, say('오 후원'));
  ck('다음 전송에 금액과 말이 실리고, 진행자가 읽는다', /\[후원 500코인\] 신곡 불러 주세요/.test(J(next.send)) && /앤이\(가\) 읽고 반응/.test(J(next.send)), '');
  ck('한 번만 실린다 — 그 응답의 이번 줄로 넘어간다', !next.out.state.stream.out.length && next.out.state.stream.live.from === 4 && !next.out.state.stream.chat.some((c) => c.n) && !/방금 들어온/.test(J(turn(next.out.state, []).send)), J(next.out.state.stream.live));
  ck('못 보내는 것 — 돈이 모자람 · 표에 없는 금액 · 빈 말 · 방송이 꺼짐', J([send(base, { amount: 2000 }), send(base, { amount: 7 }), send(base, { body: '  ' }), send(start(), { body: '하이' })].map((r) => [r.ok, r.state.vars.coin])) === J([[false, 1000], [false, 1000], [false, 1000], [false, 1000]]) && /모자라/.test(send(base, { amount: 2000 }).why), '');
  ck('말 없이 후원만 해도 된다', send(base, { amount: 100 }).ok && /말 없이/.test(J(engine.sendPhase(BOT, send(base, { amount: 100 }).state, rng))), '');
  let many = base; for (const [body, amount] of [['첫 후원', 100], ['둘', 0], ['셋', 0], ['넷', 0]]) many = send(many, { body, amount }).state;
  ck('네 번 보내면 세 개만 싣되 후원한 말은 안 빠진다', J(many.stream.out.map((x) => x.b)) === J(['첫 후원', '셋', '넷']), J(many.stream.out.map((x) => x.b)));
  const ended = engine.runInstant(BOT, a.state, 'end').state, last = turn(ended, []);
  ck('보내고 바로 방송을 꺼도 말은 전해진다', /방송이 끝나기 직전/.test(J(last.send)) && !last.out.state.stream.live && !last.out.state.stream.out.length, '');
  const later = turn(engine.runInstant(BOT, last.out.state, 'go').state, say('새 방송')).out.state.stream;
  ck('보내고 바로 끈 말은 다음 방송의 채팅에 안 낀다', J(later.chat.map((c) => c.b)) === J(['새 방송']), J(later.chat));
  const first = turn(send(on, { body: '첫 손님' }).state, say('안녕')).out.state.stream;
  ck('켜고 첫 응답 전에 보낸 말도 그 방송의 채팅에 남는다', J(first.chat.map((c) => c.b)) === J(['첫 손님', '안녕']), J(first.chat));
  const staff = clone(BOT); staff.stream.send = { as: 'staff', name: '매니저' };
  const st = engine.castSend(staff, base, { name: '사칭', body: '질문은 하나씩', amount: 100 });
  ck('운영자 봇 — 후원을 안 열었으면 금액을 못 고르고, 이름은 정해진 이름', !st.ok && engine.castSend(staff, base, { name: '사칭', body: '질문은 하나씩' }).state.stream.chat.at(-1).w === '매니저', st.why);
}

// ── ⑥ 채팅 갱신 ──
{
  const st = clone(one.out.state), p = S.refreshPrompt(BOT, st, { narrative: '앤이 웃었다.' });
  ck('요청에 방금 장면과 바로 앞 채팅이 들고, 후원은 안 만든다', /앤이 웃었다/.test(p) && /화면 좋다/.test(p) && /후원이 없다/.test(p), '');
  const n = S.applyMore(BOT, st, S.parseRefresh('```json\n{"stream":[{"who":"가","text":"더"}]}\n```', engine.extractJsonObject));
  ck('받은 줄이 뒤에 붙고, 이번 응답의 줄은 그대로 이번 줄이다', n === 1 && st.stream.live.from === 1 && st.stream.live.more === 4 && st.stream.chat.length === 4, J(st.stream.live));
  S.applyMore(BOT, st, [{ who: '나', text: '또' }]);
  ck('또 갱신해도 갱신한 첫 줄의 자리는 그대로, 다음 응답에서 지워진다', st.stream.live.more === 4 && st.stream.chat.length === 5 && turn(st, say('다음')).out.state.stream.live.more === undefined, J(st.stream.live));
  // 2초에 하나씩 — 줄마다 '앞으로 몇 초'가 붙는다. 다시 그려도 남은 시간만 기다린다
  const waits = (o) => [...V.castList(st.stream.chat, { from: 1, more: 4, ...o }).matchAll(/sim-cast-ln([^"]*)"/g)].slice(-2).map((m) => /sim-cast-q-(\d+)/.exec(m[1])?.[1] ?? null), drip = { from: 4, t: 1000 };
  ck('갱신한 줄은 2초 간격으로 기다렸다 뜬다', J([waits({ drip, now: 1000 }), waits({ drip, now: 2500 }), waits({ drip, now: 9000 }), waits({})]) === J([['0', '2'], [null, '0'], [null, null], [null, null]]), J([waits({ drip, now: 1000 }), waits({ drip, now: 2500 })]));
  ck('옛 판의 상태(all: 1)도 받은 줄을 다 켜 둔다', V.moreOf({ from: 4, all: 1 }) === 4 && V.moreOf({ from: 4 }) === null, '');
  ck('못 읽는 답은 null — 상태를 안 건드린다', S.parseRefresh('죄송합니다', engine.extractJsonObject) === null && S.applyMore(BOT, clone(st), null) === 0, '');
  ck('방송 중이 아니면 요청을 안 만든다', S.refreshPrompt(BOT, start()) === null, '');
}

// ── ⑦ 무대 — 라이브에서만 세 명 ──
const tag = (w, e = 'smile') => `<img="${w}.${e}">\n\n"말."`, body = (...ws) => ws.map((w) => tag(w)).join('\n\n');
const draw = (text, live = one.out.state.stream, o = {}) => vn.renderVnMessage(text, { cfg: vn.vnConfig(BOT), packs: BOT.assets.packs, n: 1, assetSet: null, picks: new Map(), startWords: null, endWords: { place: '', time: '', weather: '' }, startPlace: null, endPlace: null, moveAnchor: null,
  prevChars: [], statusHtml: '<div class="sim-status">상태</div>', statusTop: false, buttons: [], fsOk: true, fs: null, cast: live && { live: live.live, chat: live.chat, tools: true, post: true }, ...o }).html;
const lastLayer = (html) => [...html.split('class="sim-vn-inline"')[0].matchAll(/sim-vn-layer sim-vn-l-\d+[^"]*"[\s\S]*?<\/div><\/div>/g)].at(-1)[0];
const seats = (html) => Object.fromEntries([...lastLayer(html).matchAll(/sim-vn-ch-([lcr])[^>]*?raw::(\w+)\./g)].map((m) => [m[1], m[2]]));
{
  ck('평소 무대는 두 명 — 셋째가 오면 조용한 사람이 빠진다', J(seats(draw(body('ann', 'bea', 'cat'), null))) === J({ l: 'cat', r: 'bea' }), J(seats(draw(body('ann', 'bea', 'cat'), null))));
  const three = draw(body('ann', 'bea', 'cat'));
  ck('라이브는 세 명 — 셋째가 가운데, 먼저 있던 둘은 제자리', J(seats(three)) === J({ l: 'ann', r: 'bea', c: 'cat' }) && /sim-vn-k3/.test(lastLayer(three)), J(seats(three)));
  ck('넷째 — 진행자(앤)는 제일 오래 조용했어도 남는다', J(seats(draw(body('ann', 'bea', 'cat', 'dan')))) === J({ l: 'ann', r: 'dan', c: 'cat' }), J(seats(draw(body('ann', 'bea', 'cat', 'dan')))));
  const noHost = clone(one.out.state.stream); noHost.live.host = '';
  ck('진행자를 안 적었으면 가장 오래 조용한 사람이 빠진다', J(seats(draw(body('ann', 'bea', 'cat', 'dan'), noHost))) === J({ l: 'dan', r: 'bea', c: 'cat' }), '');
  ck('라이브 틀 — 가운데 배치와 숨기기를 안 단다', (() => { const h = draw(tag('ann'), undefined, { fs: { pin: null, center: true, hidden: true, paged: true } }), c = /class="(sim-vn-frame[^"]*)"/.exec(h)[1]; return /sim-vn-live/.test(c) && !/center|hidebox/.test(c) && /paged/.test(c); })(), '');
  ck('라이브가 아닌 글은 클래스 · 채팅이 없다', !/sim-vn-live|sim-cast-chat"|sim-vn-k\d/.test(draw(body('ann', 'bea'), null).replace(/<style>[\s\S]*?<\/style>/g, '')), '');
  { const off = clone(BOT); delete off.stream; ck('안 적은 봇의 무대에는 방송 CSS가 한 글자도 없다', !/sim-cast|sim-vn-live|sim-vn-k\d/.test(draw(body('ann', 'bea', 'cat'), one.out.state.stream, { cfg: vn.vnConfig(off) })), ''); }
  { const css = (h) => [...h.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('');
    ck('메시지 CSS는 라이브든 아니든 같은 글자다', css(draw(tag('ann'))).includes('.sim-cast-') && css(draw(tag('ann'))) === css(draw(tag('ann'), null)), ''); }   // 방송을 한 적이 없는 채팅은 test-vn-style
  const evil = clone(one.out.state.stream); evil.chat = [{ i: 1, k: 'c', w: '<b>x', b: '</div><img src=x onerror=1> {{raw::a}} **굵게** `코드` |표|' }]; evil.live = { ...evil.live, title: '<script>', topic: '{{user}}', from: 1 };
  const chat = /<div class="sim-cast-chat">[\s\S]*?<style>/.exec(draw(tag('ann'), evil))[0];
  ck('채팅과 제목이 화면을 못 깬다 — 태그 · CBS · 마크다운 글자', !/<img|<script|\{\{|\*\*|`|\|/.test(chat) && !/<script>|\{\{user/.test(draw(tag('ann'), evil).split('<style>')[0]), chat.slice(0, 300));
  const pages = V.castList(Array.from({ length: 4 }, (_, i) => ({ i: i + 1, k: 'c', w: 'a', b: String(i) })), { from: 1, pages: 2, at: 0 });
  ck('눌러서 읽기 — 묶음마다 나눠 켠다', (pages.match(/sim-cast-on/g) || []).length === 2 && (pages.match(/sim-cast-r-1/g) || []).length === 2, '');
  ck('스크롤로 읽기 — 첫 줄은 처음부터, 나머지는 스크롤 자리에 고르게', J([...pages.matchAll(/sim-cast-p-(\d+)/g)].map((m) => m[1])) === J(['0', '6', '12', '18']), J([...pages.matchAll(/sim-cast-p-(\d+)/g)].map((m) => m[1])));
  const duo = clone(BOT); duo.stream.with = '비 · 캣';
  const d = turn(engine.runInstant(duo, start(), 'go').state, say('둘 더'), duo), bad = clone(duo); bad.stream.with = '{없는것}';
  ck('함께 나오는 사람 — 메인이 알고, 화면 이름 띠에 뜬다', /함께 나오는 사람: 비 · 캣/.test(J(d.send)) && d.out.state.stream.live.with === '비 · 캣' && /sim-cast-co">비 · 캣</.test(draw(tag('ann'), d.out.state.stream)) && !/함께 나오는 사람/.test(J(one.send)) && !('with' in one.out.state.stream.live), J(d.out.state.stream.live));
  ck('함께 나오는 사람 — 없는 변수를 적으면 검증이 잡는다', SC.require('validate').validateSchema(bad).errors.some((e) => e.path === '$.stream.with'), '');
}

// ── ⑧ 세션 · 단추 · 변수 쓰임 ──
(async () => {
  const mem = new Map(), ses = new SimSession(BOT, { get: async (k) => mem.get(k) ?? null, set: async (k, v) => { mem.set(k, v); }, del: async (k) => { mem.delete(k); }, keys: async () => [...mem.keys()] }, { chatId: 'x' });
  try {
    ses.current = on;
    await ses.store.save('send', 1, engine.sendPhase(BOT, on, rng).state);
    const r = await ses.onOutput(2, J({ changes: {}, stream: say('세션으로') }));
    ck('세션이 응답의 채팅을 실어 나른다', r.state.stream.chat.at(-1)?.b === '세션으로', J(r.state.stream.chat));
  } catch (e) { ck('세션이 응답의 채팅을 실어 나른다', false, e.message); }
  const D = SC.require('render').decodeHitClass;
  ck('새 단추 둘을 읽는다', J([D('x-risu-sim-hit x-risu-sim-hitvn-chat'), D('sim-hitvn-say')]) === J([{ kind: 'vn', op: 'chat' }, { kind: 'vn', op: 'say' }]), '');
  const { varReferenceIndex, planVarPurge } = SC.require('editor'), idx = varReferenceIndex(BOT), of = (id) => (idx.get(id) || []).filter((x) => x.where === '라이브 방송').map((x) => x.what);
  ck('편집기가 방송이 쓰는 변수를 안다', of('live_on').includes('켜지는 조건') && of('coin').includes('후원할 돈') && of('tip').includes('시청자 후원') && of('fans').length >= 2, J([of('live_on'), of('coin'), of('fans')]));
  const plan = planVarPurge(BOT, ['coin']);
  ck('쓰는 변수를 지우려 하면 막는다', J(plan).includes('라이브 방송'), J(plan).slice(0, 200));
  const n = R.filter((r) => r[0]).length;
  for (const [ok, name, x] of R) console.log(`${ok ? '✓' : '✗'} ${name}${!ok && x !== '' ? ` → ${String(x).slice(0, 400)}` : ''}`);
  console.log(`\ntest-stream: ${n} passed, ${R.length - n} failed`);
  process.exit(n === R.length ? 0 : 1);
})();
