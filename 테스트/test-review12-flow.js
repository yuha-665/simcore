const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.59.0 전체 점검 — 턴 흐름과 저장. 플러그인을 가짜 리수(fixtures/fake-risu.js)에 통째로 띄우고 리수가 하는 순서대로 훅을 부른다.
// ① 가운데 글 삭제 ② 실패한 리롤 · 전송 ③ 지우고 다시 쓰기 ④ 답을 기다리며 다른 채팅 ⑤ 단추는 보이는 채팅의 것 ⑥ 다른 채팅의 상태창
// ⑦ 처리하다 끊긴 응답 ⑧ 답하지 않는 보조 ⑨ 늦은 실패 표식 ⑩ 스와이프 ⑪ 시트 봇의 다시 반영 ⑫ 다시 반영이 도는 동안 ⑬ 채팅을 통째로 읽는 횟수 ⑭ 보낸 채팅을 놓치지 않는다 ⑮ 명령으로 한 즉시 처리
// 하나만: node 테스트/test-review12-flow.js ④   ·   V=1 = 자세히   ·   무작위로 섞은 것은 test-flow-random.js
const fs = require('fs');
const { boot, ok, fail, text, sleep, until, J, C } = require('./fixtures/fake-risu');
const R = []; const ck = (n, c, x = '') => R.push([!!c, n, x]);

const int = (id, label, init, max) => ({ id, label, type: 'int', init, min: 0, max });
const BOT = {
  simcore: '0.1', meta: { name: '흐름 시험' },
  vars: [int('hp', '체력', 50, 100), { ...int('gold', '금화', 100, 99999), cmd: '금화' }, int('ticks', '지난 턴', 0, 999)],
  rules: { onTurn: [{ set: 'ticks', expr: 'ticks + 1' }], events: [{ id: 'slide', when: 'ticks == 1', once: true, notify: '산사태가 길을 막았다', effects: [] }] },
  actions: [{ id: 'buy', label: '사기', instant: true, effects: [{ set: 'gold', expr: 'gold - 10' }], inject: '물건을 샀다' }, { id: 'rest', label: '쉬기', mode: 'oneshot', effects: [{ set: 'hp', expr: 'min(100, hp + 20)' }], inject: '푹 쉬었다' }, { id: 'drill', label: '훈련', mode: 'hold', effects: [{ set: 'gold', expr: 'gold - 1' }] }],
  promptState: { template: '체력 {hp} 금화 {gold}' }, updater: { allow: [{ id: 'hp', maxDelta: 100 }, { id: 'gold', maxDelta: 9000 }] },
  statusUI: { mode: 'auto', groups: [{ label: '상태', items: [{ var: 'hp' }, { var: 'gold' }] }] },
};
const bot = (f) => { const s = C(BOT); f(s); return s; };
const st = (vars, turn) => J({ vars, meta: { turn, setupDone: true, armed: {}, actionLastUsed: {}, eventLastFired: {}, firedOnce: { slide: true }, pendingNotifies: [] } });
const g3 = (v) => v && `${v.hp}/${v.gold}/${v.ticks}`;                        // 체력/금화/지난 턴
const block = (w) => w.sent?.at(-1)?.content ?? '';                             // 이번 전송에 실린 상태 블록
/** 답을 손으로 놓는 보조 — asked(): 부를 때까지 기다린다 · give(답) */
const held = () => { let go = null, n = 0; const f = () => new Promise((r) => { n++; go = r; }); f.asked = () => until(() => !!go); f.count = () => n; f.give = (a) => { const r = go; go = null; r(a); }; return f; };
const gate = () => { let go; const p = new Promise((r) => { go = r; }); p.open = go; return p; };
const BEE = () => ({ id: 'B', message: [{ role: 'user', data: 'ㄱ' }, { role: 'char', data: '비 하나.\n\n⟦simcore:1⟧' }, { role: 'user', data: 'ㄴ' }, { role: 'char', data: '비 둘.\n\n⟦simcore:3⟧' }] });
const BEE_SAVE = () => new Map([['sim:c0:B:out:1', st({ hp: 90, gold: 900, ticks: 1 }, 1)], ['sim:c0:B:out:3', st({ hp: 80, gold: 800, ticks: 2 }, 2)]]);
const win = (w, i) => w.screen().find((x) => x.i === i)?.text ?? '';               // 화면에 보이는 i번 글
const outs = (w, key) => [1, 3, 5, 2, 4].map((i) => [i, w.snap('out', i, key)]).filter(([, s]) => s).map(([i, s]) => `${i}=${g3(s.vars)}`).sort().join(' ');

const T = {};
T['① 가운데 글을 지운다'] = async () => {
  for (const [name, at, n, stream] of [['한 쌍', 2, 2, false], ['두 쌍', 2, 4, false], ['맨 앞 한 쌍', 0, 2, false], ['한 쌍 · 스트리밍', 2, 2, true], ['응답 하나만', 3, 1, false]]) {
    const w = await boot({ schema: BOT, llm: () => ok({ gold: 100 }) });
    for (const t of ['하나', '둘', '셋', '넷', '다섯']) { await w.send(t, `${t} 장면.`, { stream }); await w.settle(); }
    w.chat().message.splice(at, n);
    const got = [];
    for (const t of ['여섯', '일곱', '여덟']) { await w.send(t, `${t} 장면.`, { stream }); await w.settle(); got.push(`${w.vars().gold}/${w.vars().ticks}`); }
    ck(`★ ${name} 지우고 이어 쓴다 — 턴이 되돌아가지 않는다`, J(got) === J(['700/6', '800/7', '900/8']), J(got));
    const off = w.chat().message.flatMap((m, i) => (m.role === 'char' ? [[i, Number(/⟦simcore:(\d+)⟧/.exec(m.data)?.[1])]] : [])).filter(([i, k]) => i !== k);
    ck(`${name} — 마커 번호도 제자리로 고쳐진다`, !off.length, J(off));
  }
  { // 지우고, 이어 쓰고, 또 지운다 — 새 응답의 번호가 옛 이동 기록과 겹치지 않는다
    const w = await boot({ schema: BOT, llm: () => ok({ gold: 100 }) }); for (const t of 'abcd') await w.send(t, `${t} 장면.`);
    w.chat().message.splice(2, 2); await w.send('e', 'e 장면.'); await w.send('f', 'f 장면.'); w.chat().message.splice(2, 2); await w.send('g', 'g 장면.'); await w.send('h', 'h 장면.');
    ck('★ 두 번에 걸쳐 지워도 그대로 이어진다', w.vars().gold === 900 && w.vars().ticks === 8, g3(w.vars()));
  }
  { // 지운 직후의 화면 — 남은 창들은 저마다 제 값이다
    const w = await boot({ schema: BOT, llm: () => ok({ gold: 100 }) }); for (const t of 'abcd') await w.send(t, `${t} 장면.`);
    w.chat().message.splice(2, 2); const seen = [await w.show(1), await w.show(3), await w.show(5)];
    ck('지운 직후에도 창마다 제 값', [200, 400, 500].every((g, i) => seen[i].includes(`금화 ${g}`)), J(seen));
  }
  { // 지운 뒤 나갔다 들어와 마지막 응답을 리롤 — 재정렬이 pre를 지워 지금 상태 위에 또 얹혔다
    const w = await boot({ schema: BOT, chars: [{ chats: [{ id: 'A', message: [] }, BEE()] }], store: BEE_SAVE(), llm: () => ok({ hp: -5, gold: 100 }) });
    for (const t of 'abc') await w.send(t, `${t} 장면.`);
    w.chat().message.splice(2, 2); w.go(0, 1); await until(() => w.session()?.chatId === 'B'); w.go(0, 0); await until(() => w.session()?.chatId === 'A');
    ck('지우고 다시 들어와도 지금 값', g3(w.vars()) === '35/400/3', g3(w.vars()));
    await w.reroll('c 장면 다시.'); const a = g3(w.vars()); await w.reroll('c 장면 또.');
    ck('★ 그 뒤의 리롤이 두 번 세지 않는다 (몇 번을 해도 같다)', a === '40/300/2' && g3(w.vars()) === a, J([a, g3(w.vars())]));
  }
  { // 지운 직후의 리롤이 실패 — 리수가 옛 마커째로 원본을 되돌린다
    const w = await boot({ schema: BOT, llm: () => ok({ gold: 100 }) }); for (const t of 'abcd') await w.send(t, `${t} 장면.`);
    w.chat().message.splice(2, 2); await w.reroll('x', { fail: true }); await w.send('e', 'e 장면.'); await w.send('f', 'f 장면.');
    ck('지운 직후의 리롤이 실패해도 이어진다', w.vars().gold === 700 && w.vars().ticks === 6, g3(w.vars()));
  }
  { // 앞의 글을 지우고 리롤한 뒤 ‹ ›로 앞 글에 넘긴다 — 그 글에는 옛 번호가 박혀 있다
    const w = await boot({ schema: BOT, llm: (_, m) => ok({ gold: /둘째/.test(m[0].content) ? 42 : 30 }) }); await w.send('간다', 'x', { fail: true }); await w.send('하나', '첫째 글.'); w.chat().message.splice(0, 1); await w.show(1); await w.reroll('둘째 글.');
    w.swipe(0); await w.show(1); await sleep(400); ck('넘겨 보기만 했는데 상태가 옛 응답의 것으로 바뀌지 않는다', g3(w.vars()) === '50/142/1' && outs(w) === '1=50/142/1', J([g3(w.vars()), outs(w)]));
  }
  { // 그 뒤로 더 가다가 지우고 넘긴다 — 옛 번호 자리에는 그사이 지운 응답의 것이 있다
    const w = await boot({ schema: BOT, llm: (_, m) => ok({ gold: Number(/(\d+)냥/.exec(m[0].content)?.[1] ?? 0) }) }); await w.send('하나', '1냥을 주웠다.'); await w.send('둘', '2냥을 주웠다.'); w.chat().message.splice(0, 2); await w.show(1); await w.reroll('30냥을 주웠다.'); await w.send('셋', '400냥을 주웠다.');
    w.chat().message.splice(2, 2); w.wait(1000); await w.show(1); await sleep(300); const a = g3(w.vars()); w.swipe(0); await w.show(1); await sleep(400); ck('더 가다가 지우고 앞 글로 넘겨도 지운 응답의 값이 안 나온다', a === '50/130/1' && g3(w.vars()) === a, J([a, g3(w.vars()), outs(w)]));
  }
  { // 앞 주고받기를 지우고 누른 리롤이 실패 → 되돌아온 글을 [다시 반영]. 그 앞자리의 전송 기록은 실패한 리롤의 것이다
    const w = await boot({ schema: BOT, llm: (_, m) => (/둘째/.test(m[0].content) ? fail('fetch failed') : ok({ gold: 40 })) }); await w.send('하나', '첫째 글.'); await w.send('둘', '둘째 글.'); w.chat().message.splice(0, 2); await w.show(1); await w.reroll('x', { fail: true }); await w.show(1); await sleep(300);
    w.llm = () => ok({ gold: 40 }); await w.press('sim-hitaux-again'); await until(() => w.vars().gold !== 140, 1500); ck('★ 지운 뒤 리롤이 실패한 글을 다시 반영해도 앞의 것이 안 빠진다', g3(w.vars()) === '50/180/2', g3(w.vars()));
  }
};

T['② 답 없이 끝난 전송'] = async () => {
  for (const stream of [false, true]) {
    const w = await boot({ schema: BOT, llm: () => ok({ hp: -5, gold: 40 }) }), S = stream ? '스트리밍' : '비스트리밍';
    await w.send('하나', '화살이 스쳤다.', { stream }); await w.settle();
    await w.reroll('x', { stream, fail: true });
    ck(`★ 리롤이 실패하면 되돌아온 응답의 값이 그대로 보인다 (${S})`, /체력 45 금화 140/.test(await w.show(1)), await w.show(1));
    ck(`그 자리에서 단추도 바로 눌린다 (${S})`, !(await w.act('buy')).length && w.vars().gold === 130, J([w.alerts, g3(w.vars())]));
    await w.send('둘', '걸었다.', { stream }); await w.settle();
    ck(`★ 이어서 쓰면 그 응답의 변화가 남아 있다 (${S})`, g3(w.vars()) === '40/170/2', g3(w.vars()));
  }
  { // 화면이 다시 안 그려져도(그리기 훅이 안 불려도) 다음 말은 제자리에서
    const w = await boot({ schema: BOT, llm: () => ok({ hp: -5, gold: 40 }) });
    await w.send('하나', '화살이 스쳤다.'); await w.reroll('x', { fail: true }); await w.send('둘', '걸었다.');
    ck('★ 실패한 리롤 뒤 바로 보통 말을 보낸다', g3(w.vars()) === '40/180/2', g3(w.vars()));
    await w.send('셋', 'x', { fail: true }); w.wait(121000); await sleep(200);   // 2분이 지나 잠금이 풀린 뒤
    await w.act('buy'); ck('★ 2분 뒤 산 것이 앞 응답의 저장본에 얹힌다', g3(w.snap('out', 3).vars) === '40/170/2', g3(w.snap('out', 3).vars));
  }
  { // 산 뒤에 리롤을 눌렀다가 글이 오는 중에 멈춘다
    const w = await boot({ schema: BOT, llm: () => ok({ gold: 40 }) }); await w.send('하나', '첫 장면이다. 길게 이어진다.', { stream: true }); await w.settle(); await w.act('buy');
    const n = w.calls.length; await w.reroll('둘째로 쓴 긴 장면이다. 이어진다.', { stream: true, stopAt: 3 }); await w.settle();
    ck('★ 리롤을 멈추면 그 전 그대로 — 산 것도 남고 보조를 다시 안 부른다', g3(w.vars()) === '50/130/1' && w.calls.length === n, J([g3(w.vars()), w.calls.length - n]));
  }
  for (const [name, f] of [['새 말을 이어 쓴다', async () => {}], ['내 말을 지우고 새로 쓴다', async (w) => { w.chat().message.pop(); }]]) {
    const w = await boot({ schema: BOT }); await w.send('하나', '첫 장면.'); await w.hooks.input('/액션 쉬기'); await w.send('둘', 'x', { fail: true }); await f(w); await w.send('둘 다시', '둘째 장면.');
    ck(`★ 전송이 실패한 뒤 ${name} — 이벤트 소식과 걸어 둔 액션이 AI에게 간다`, /산사태/.test(block(w)) && /푹 쉬었다/.test(block(w)) && g3(w.vars()) === '70/100/2', J([/산사태/.test(block(w)), /푹 쉬었다/.test(block(w)), g3(w.vars())]));
  }
  { // 실패한 말을 지우면 기다릴 것 없이 단추가 눌린다
    const w = await boot({ schema: BOT, llm: () => ok({ gold: 40 }) }); await w.send('하나', '첫 장면.'); await w.send('둘', 'x', { fail: true }); w.chat().message.pop();
    ck('실패한 말을 지우면 단추가 바로 눌린다', !(await w.act('buy')).length && g3(w.vars()) === '50/130/1', J([w.alerts, g3(w.vars())]));
  }
};

T['③ 지우고 다시 쓴다'] = async () => {
  const S = bot((s) => { s.actions.push({ id: 'song', label: '노래', mode: 'oneshot', keywords: ['노래한다'], effects: [{ set: 'hp', expr: 'hp + 7' }] }); s.rules.events.push({ id: 'fork', when: 'ticks == 1', once: true, notify: '갈림길', effects: [], choices: [{ label: '왼쪽', effects: [{ set: 'gold', expr: 'gold + 500' }] }, { label: '오른쪽', effects: [] }] }); });
  for (const [name, say, want] of [['/금화 +300', '/금화 +300\n둘', '50/400/1'], ['/액션 쉬기', '/액션 쉬기\n둘', '70/100/1'], ['낱말', '노래한다', '57/100/1'], ['/선택 1', '/선택 1\n둘', '50/600/1']]) {
    const w = await boot({ schema: S }); await w.send('하나', '첫 장면.'); await w.send('둘', '둘째 장면.'); w.chat().message.splice(2, 2);
    await w.send(say, '다시 쓴 둘째 장면.'); ck(`★ 마지막 주고받기를 지우고 다시 쓴 글의 ${name}`, g3(w.snap('send', 2).vars) === want, g3(w.snap('send', 2).vars));
  }
  {
    const w = await boot({ schema: BOT, screen: true, llm: (n) => ok(n === 2 ? { hp: -30, gold: 1000 } : { hp: -5, gold: 40 }) }); await w.send('하나', '첫 장면.'); await w.send('둘', '둘째 장면.'); await sleep(20); w.wait(1000); w.edit((m) => m.splice(2, 2));
    await w.painted(); const at0 = win(w, 1); await until(() => /쉬기/.test(win(w, 1)), 1500); ck('★ 지우면 남은 응답의 상태창에 단추가 제자리에서 돌아온다 — 값은 처음부터 그 글의 것', /체력 45 금화 140/.test(at0) && /체력 45 금화 140/.test(win(w, 1)) && /쉬기/.test(win(w, 1)), J([at0, win(w, 1)]));
    await w.act('rest'); ck('★ 지운 뒤 단추를 누르면 남은 응답의 상태에서 — 지운 턴의 값이 아니라', g3(w.vars()) === '45/140/1' && w.session().current.meta.armed.rest, J([g3(w.vars()), w.session().current.meta.armed]));
    await w.send('둘 다시', '다른 둘째 장면.'); ck('★ 지운 뒤 걸어 둔 액션이 다시 쓴 글에 반영된다', g3(w.snap('send', 2).vars) === '65/140/1' && /푹 쉬었다/.test(block(w)), g3(w.snap('send', 2).vars));
  }
  { // 답이 실패한 뒤 하나뿐인 응답까지 지운다 — 유저 글만 남아 번호 달린 글이 안 그려진다
    const w = await boot({ schema: BOT, screen: true, clock: true, llm: () => ok({ gold: 40 }) }); for (let i = 0; i < 5; i++) await w.run(w.send('말' + i, 'x', { fail: true })); await w.run(w.send('하나', '첫 장면.')); await w.pass(2000); await w.run(w.send('둘', 'x', { fail: true })); await w.pass(2000);
    w.edit((m) => m.splice(-3)); await w.pass(4000); ck('실패한 말과 하나뿐인 응답을 같이 지우면 처음 상태로', g3(w.vars()) === '50/100/0', g3(w.vars()));
  }
  { // 한참 가다가 거의 다 지운다 — 고쳐 쓸 창은 요즘 그린 것 가운데서 고른다
    const w = await boot({ schema: BOT, screen: true, clock: true, llm: () => ok({}) }); for (let i = 0; i < 11; i++) { await w.run(w.send('말' + i, i + '째 장면.')); await w.pass(2000); }
    w.edit((m) => m.splice(2)); await w.pass(3000); ck('한참 가다가 첫 응답만 남기고 지워도 그 창에 단추가 돌아온다', /사기/.test(win(w, 1)), win(w, 1));
  }
  {
    const w = await boot({ schema: BOT, llm: () => ok({ gold: 40 }) }); await w.send('하나', '첫 장면.'); await w.send('둘', '둘째 장면.'); await w.act('rest'); w.chat().message.splice(2, 2);
    await w.send('둘 다시', '다른 둘째 장면.'); ck('걸어 두고 나서 지워도 걸어 둔 것은 이어진다', g3(w.snap('send', 2).vars) === '70/140/1', g3(w.snap('send', 2).vars));
  }
  { // 시작 프리셋은 얹기만 하고 저장하지 않는다 — 그 전에 저장해 둔 시작 전 상태로 되서면 프리셋이 빠진다
    const S2 = bot((s) => { s.setup = { presets: [{ id: 'rich', label: '부자', set: { gold: 500 } }] }; }), first = JSON.parse(st({ hp: 50, gold: 100, ticks: 0 }, 0)); first.meta.setupDone = false; first.meta.firedOnce = {};
    const w = await boot({ schema: S2, store: new Map([['sim:start-preset:c0', 'rich'], ['sim:c0:A:boot:0', J(first)]]) }); await w.send('하나', '첫 장면.'); w.chat().message.length = 0; await w.act('rest'); ck('첫 주고받기를 지워도 고른 시작 프리셋이 남는다', w.vars().gold === 500, g3(w.vars()));
    await w.send('하나 다시', '다른 첫 장면.'); ck('다시 보내도 그 프리셋에서', g3(w.vars()) === '70/500/1', g3(w.vars()));
  }
  { // 바이오로이드의 첫 화면 — 고르고 시작했다가 되돌리고 다시 고른다
    const bio = JSON.parse(fs.readFileSync(__P('../바이오로이드/바이오로이드-스키마.json'), 'utf8')), hi = '농장에 온 것을 환영한다. 여기서부터 이야기가 시작된다.';
    for (const [name, undo] of [['첫 전송이 실패해 내 말을 지우고', async (w) => { await w.send('시작', 'x', { fail: true }); w.chat().message.length = 0; }], ['첫 응답을 보고 둘 다 지우고', async (w) => { await w.send('시작', '아침 햇살이 든다.'); w.chat().message.length = 0; }], ['첫 전송이 실패해 새 채팅을 만들고', async (w) => { await w.send('시작', 'x', { fail: true }); w.newChat('NEW'); }]]) {
      const w = await boot({ schema: bio, chars: [{ firstMessage: hi }] }); await w.hooks.display(hi); await w.act('pick_hard_3'); await undo(w);
      const seen = text(await w.hooks.display(hi)), told = await w.act('pick_hard_1'); await w.send('시작', '아침 햇살이 든다.');
      ck(`★ 첫 화면 — ${name} 다시 고르면 그것으로 시작한다`, !told.length && w.snap('send', 0).vars.difficulty === '평화' && seen.length > hi.length + 40, J([told, w.snap('send', 0).vars.difficulty, seen.length]));
    }
  }
};

T['④ 답을 기다리며 다른 채팅'] = async () => {
  const two = (llm, more = {}) => boot({ schema: BOT, chars: [{ chats: [{ id: 'A', message: [] }, BEE()] }], store: BEE_SAVE(), llm, ...more }), A = 'sim:c0:A', B = 'sim:c0:B', B0 = '1=90/900/1 3=80/800/2';
  for (const [name, act] of [['말을 보낸다', (w) => w.send('ㄷ', '비 셋.', { stream: true })], ['패널을 연다', (w) => w.buttons.get('chat')().catch(() => {})], ['보기만 한다', (w) => w.show(3)]]) {
    const aux = held(), w = await two((n, m) => (n === 1 ? aux() : ok({}))); await w.send('하나', '화살이 스쳤다.', { stream: true }); await aux.asked();
    w.go(0, 1); const p = act(w); await sleep(20); aux.give(ok({ hp: -5, gold: 40 })); await p; await w.settle(); await sleep(30);
    ck(`★ 보조가 도는 사이 다른 채팅에서 ${name} — 그 응답은 보낸 채팅에`, g3(w.snap('out', 1, A)?.vars) === '45/140/1', outs(w, A) || '(없음)');
    ck(`보고 있는 채팅은 그대로 (${name})`, outs(w, B).startsWith(B0) && w.session().chatId === 'B' && !/45|140/.test(J(w.chars[0].chats[1].scriptstate ?? {})), outs(w, B) + J(w.chars[0].chats[1].scriptstate));
    ck(`채팅 변수도 보낸 채팅에 (${name})`, w.chars[0].chats[0].scriptstate?.$hp === '45', J(w.chars[0].chats[0].scriptstate));
  }
  for (const stream of [false, true]) for (const [name, slow] of [['글이 오기 전', false], ['2분 넘게 걸리는 답', true]]) {
    const w = await two(() => ok({ hp: -5, gold: 40 })), g = gate(), p = w.send('하나', '화살이 스치고 금화를 주웠다. 이야기가 길게 이어졌다. 끝.', { stream, hold: g }), S = `${name} · ${stream ? '스트리밍' : '비스트리밍'}`;
    await until(() => !!w.snap('send', 0, A)); w.go(0, 1); await sleep(20); if (slow) { w.wait(121000); await sleep(200); }
    g.open(); await p; await w.settle(); await sleep(30);
    ck(`★ ${S} — 다른 채팅을 보고 있어도 보낸 채팅에 적힌다`, g3(w.snap('out', 1, A)?.vars) === '45/140/1' && outs(w, B) === B0, `${outs(w, A) || '(없음)'} | ${outs(w, B)}`);
    ck(`글의 번호도 보낸 채팅의 것 · 보조는 글을 끝까지 읽는다 (${S})`, /⟦simcore:1⟧$/.test(w.chars[0].chats[0].message[1].data) && /이어졌다\. 끝\./.test(w.calls[0]), w.chars[0].chats[0].message[1].data.slice(-16));
    w.go(0, 0); await until(() => w.session()?.chatId === 'A'); ck(`돌아오면 그 값이다 (${S})`, g3(w.vars()) === '45/140/1', g3(w.vars()));
  }
  { // 갔다가 답이 오기 전에 돌아온다 — 세션을 다시 세웠어도 결과를 넘겨받는다
    const w = await two(() => ok({ hp: -5, gold: 40 })), g = gate(), p = w.send('하나', '화살이 스쳤다.', { hold: g }); await until(() => !!w.snap('send', 0, A));
    w.go(0, 1); await until(() => w.session()?.chatId === 'B', 1000); w.go(0, 0); await until(() => w.session()?.chatId === 'A'); const told = await w.act('buy'); g.open(); await p; await sleep(20);
    ck('돌아온 채팅은 아직 답을 기다리는 중이라 막는다', told.length === 1, J(told));
    ck('★ 갔다가 돌아온 뒤 답이 와도 화면의 값이 맞다', g3(w.vars()) === '45/140/1' && /체력 45/.test(await w.show(1)), J([g3(w.vars()), await w.show(1)]));
    await w.send('둘', '걸었다.'); ck('이어서 써도 맞다', g3(w.vars()) === '40/180/2', g3(w.vars()));
  }
  { // 답이 온 직후 새 채팅 — 새 채팅은 0번에 들어오고 보낸 채팅은 1번으로 밀린다
    const P = require('../core/profile'), hard = bot((s) => { s.vars[0].init = 10; }), aux = held();
    const w = await boot({ schema: BOT, chars: [{ lore: [{ comment: '⚙simcore:어려움', content: P.entryContent(P.diffSchema(BOT, hard), {}) }] }], llm: aux });
    await globalThis.__simcoreProfile.switchProfile('어려움'); await w.send('하나', '첫 장면.', { stream: true }); await aux.asked();
    w.newChat('NEW'); aux.give(ok({ hp: 30 })); await w.settle(); await sleep(20);
    ck('★ 보조가 도는 사이 만든 새 채팅에 앞 채팅의 값이 안 적힌다', !w.chat().scriptstate?.$hp || w.chat().scriptstate.$hp === '50', J(w.chat().scriptstate));
    ck('밀려난 채팅에는 제대로 적힌다', w.cur().chats[1].scriptstate?.$hp === '40' && w.snap('out', 1, A)?.vars.hp === 40, J(w.cur().chats[1].scriptstate));
    await w.hooks.input('/액션'); const s = globalThis.__simcoreProfile.state(); ck('★ 새 채팅은 고른 적 없는 판으로 서지 않는다', s.currentProfile === '' && s.session.current.vars.hp === 50, J([s.currentProfile, s.session.current.vars.hp]));
  }
  { // 그림을 보조가 고르는 봇 — 답을 기다리며 다른 캐릭터를 보고 있어도 제 카드의 그림을 쓴다
    const S = bot((s) => { s.assets = { by: 'aux', packs: [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['rose'] }, { id: 'mood', values: ['default', 'smile'], fallback: 'default' }] }] }; }), aux = held();
    const w = await boot({ schema: S, chars: [{ assets: [['rose.default', 'x', 'webp'], ['rose.smile', 'y', 'webp']] }, { schema: null, assets: [['kitten', 'z', 'webp']], chats: [{ id: 'P', message: [{ role: 'user', data: 'ㄱ' }, { role: 'char', data: 'ㄴ' }] }] }], llm: aux });
    const p = w.send('하나', '로즈가 웃었다.'); await aux.asked(); w.go(1); await sleep(200); aux.give(ok({}, { image: { who: 'rose', mood: 'smile' } })); await p;
    ck('★ 다른 캐릭터를 보고 있어도 그 응답의 그림이 들어간다', w.chars[0].chats[0].message[1].data.startsWith('<img="rose.smile">'), w.chars[0].chats[0].message[1].data);
  }
  { // 심코어를 안 쓰는 캐릭터로 가서 말을 보낸다
    const aux = held(), w = await boot({ schema: BOT, chars: [{}, { schema: null, chats: [{ id: 'P', message: [{ role: 'user', data: 'ㄱ' }, { role: 'char', data: 'ㄴ' }] }] }], llm: aux });
    await w.send('하나', '첫 장면.', { stream: true }); await aux.asked(); w.go(1); const p = w.send('안녕', '반가워.', { stream: true }); await sleep(20); aux.give(ok({ hp: -5, gold: 40 })); await p; await w.settle();
    ck('★ 심코어를 안 쓰는 캐릭터에 말을 보내도 앞 응답이 안 사라진다', g3(w.snap('out', 1, A)?.vars) === '45/140/1' && w.chat().message.at(-1).data === '반가워.', outs(w, A) || '(없음)');
    w.go(0); await until(() => !!w.session()); ck('돌아오면 그 값이다', g3(w.vars()) === '45/140/1', g3(w.vars()));
  }
  { // 심코어를 안 쓰는 캐릭터를 보는 사이 답이 온다 (비스트리밍)
    const g = gate(), w = await boot({ schema: BOT, chars: [{}, { schema: null, chats: [{ id: 'P', message: [{ role: 'user', data: 'ㄱ' }, { role: 'char', data: 'ㄴ' }] }] }], llm: () => ok({ hp: -5, gold: 40 }) });
    const p = w.send('하나', '첫 장면.', { hold: g }); await until(() => !!w.snap('send', 0, A)); w.go(1); await until(() => !w.session(), 1000); g.open(); await p;
    ck('★ 심코어를 안 쓰는 캐릭터를 보는 사이 온 답도 제 채팅에', g3(w.snap('out', 1, A)?.vars) === '45/140/1' && /⟦simcore:1⟧$/.test(w.chars[0].chats[0].message[1].data), outs(w, A) || '(없음)');
  }
};

T['⑤ 단추는 보이는 채팅의 것'] = async () => {
  {
    const w = await boot({ schema: BOT, screen: true, llm: () => ok({ hp: -5, gold: 40 }) }); await w.send('하나', '첫 장면.'); await w.send('둘', '둘째 장면.'); await w.act('rest'); await sleep(20); w.wait(1000);
    const from = w.key(); w.branch(1); await w.painted(); const at0 = win(w, 1); await until(() => /쉬기/.test(win(w, 1)), 1500);
    ck('★ 맨 위 채팅에서 분기하면 그 자리에서 분기 채팅이 선다 — 상태창에 단추도 있다', w.session().chatId === w.chat().id && [at0, win(w, 1)].every((x) => /체력 45 금화 140/.test(x)) && /쉬기/.test(win(w, 1)), J([w.session().chatId, at0, win(w, 1)]));
    ck('조작줄에 원본 채팅의 것이 안 남는다', !/쉬기/.test(String(w.strip)), J(w.strip));
    await w.act('buy'); ck('★ 분기 채팅에서 산 것은 분기 채팅에', w.vars().gold === 130 && w.snap('out', 3, from).vars.gold === 180, J([w.vars().gold, w.snap('out', 3, from).vars.gold]));
    await w.send('셋', '분기 둘째.'); ck('산 것이 다음 전송에 실린다', /금화 130/.test(block(w)), block(w).split('\n')[0]);
    await w.reroll('분기 둘째 다시.'); ck('분기 채팅의 리롤도 되감는다', g3(w.vars()) === '40/170/2', g3(w.vars()));
  }
  { // 화면을 다시 그리지 않아도(훅이 안 불려도) 단추 처리기가 먼저 채팅을 맞춘다
    const w = await boot({ schema: BOT, llm: () => ok({ gold: 40 }) }); await w.send('하나', '첫 장면.'); await w.send('둘', '둘째 장면.'); await w.act('rest'); const from = w.key(); w.branch(1);
    await w.act('buy'); ck('★ 단추를 누르면 먼저 보이는 채팅으로 맞춘다', w.session().chatId === w.chat().id && w.snap('out', 3, from).vars.gold === 180 && w.vars().gold === 130, J([w.session().chatId, w.vars().gold]));
    const w2 = await boot({ schema: BOT, llm: () => ok({}, { suggest: ['문을 연다', '돌아선다'] }) }); await w2.send('하나', '첫 장면.'); await w2.act('rest'); w2.newChat('NEW');
    w2.strip = '<span class="sim-hit sim-hitact-rest"></span>'; await w2.press('sim-hitact-rest'); ck('앞 채팅에 걸어 둔 것의 ✕를 새 채팅에서 눌러도 새 채팅에 걸리지 않는다', w2.session().chatId === 'NEW' && !w2.session().current.meta.armed.rest && w2.snap('out', 1, 'sim:c0:A').meta.armed.rest, J(w2.session().current.meta.armed));
  }
  for (const how of ['새 채팅으로 옮겨 바로 보내고 답이 오는 동안', '전송이 실패한 채팅에서 옆 채팅에 보내고 답이 오는 동안']) {
    const isNew = how.startsWith('새'), w = await boot({ schema: BOT, chars: [{ chats: [{ id: 'A', message: [{ role: 'user', data: 'ㄱ' }, { role: 'char', data: '에이.\n\n⟦simcore:1⟧' }] }, isNew ? { id: 'B', message: [] } : BEE()] }], store: new Map([['sim:c0:A:out:1', st({ hp: 91, gold: 910, ticks: 1 }, 1)], ...(isNew ? [] : BEE_SAVE())]), llm: () => ok({ hp: -1 }) });
    await until(() => !!w.session()); if (!isNew) await w.send('에이 둘', 'x', { fail: true });
    w.go(0, 1); const g = gate(), p = w.send('비', '비 장면.', { hold: g }); await until(() => !!w.snap('send', isNew ? 0 : 4, 'sim:c0:B')); w.go(0, 0); g.open(); await p; await until(() => w.session()?.chatId === 'A', 1000);
    ck(`★ ${how} 돌아오면 — 돌아온 채팅의 세션이 선다`, w.session()?.chatId === 'A' && g3(w.vars()) === '91/910/1' && /체력 91/.test(await w.show(1)), J([w.session()?.chatId, g3(w.vars())]));
    await w.act('buy'); ck(`그 화면에서 산 것도 그 채팅에 (${isNew ? '새 채팅' : '실패한 채팅'})`, w.snap('out', 1, 'sim:c0:A').vars.gold === 900 && w.chars[0].chats[0].scriptstate?.$gold === '900', J([outs(w, 'sim:c0:A'), w.chars[0].chats[0].scriptstate?.$gold]));
  }
};

T['⑥ 다른 채팅의 상태창'] = async () => {
  const Z = { simcore: '0.1', meta: { name: '영지' }, vars: [int('food', '식량', 5, 999)], updater: { allow: [{ id: 'food' }] }, statusUI: { mode: 'auto', groups: [{ label: '영지', items: [{ var: 'food' }] }] }, actions: [{ id: 'reap', label: '수확', mode: 'oneshot', effects: [] }] };
  const sides = { '다른 봇': { chars: [{}, { schema: Z, chats: [{ id: 'Z', message: BEE().message }] }], store: () => new Map([['sim:c1:Z:out:1', st({ food: 300 }, 1)], ['sim:c1:Z:out:3', st({ food: 480 }, 2)]]), at: [1, 0], now: /식량 480.*수확/, old: /식량 300/, never: /체력|금화/, act: 'reap', done: (w) => w.session().current.meta.armed.reap },
    '같은 봇의 다른 채팅': { chars: [{ chats: [{ id: 'A', message: [] }, BEE()] }], store: BEE_SAVE, at: [0, 1], now: /체력 80 금화 800.*사기/, old: /체력 90 금화 900/, never: /체력 (45|50|40)/, act: 'buy', done: (w) => w.vars().gold === 790 } };
  for (const [where, s] of Object.entries(sides)) for (const how of ['답을 기다리는 동안', '전송이 실패한 직후']) {
    const wait = how.startsWith('답'), w = await boot({ schema: BOT, chars: s.chars, store: s.store(), llm: () => ok({ hp: -5 }) });
    await w.send('하나', '첫 장면.'); const g = gate(), p = w.send('둘', '둘째 장면.', wait ? { hold: g } : { fail: true }); if (wait) await until(() => !!w.snap('send', 2, 'sim:c0:A')); else await p;
    w.go(...s.at); const now = await w.show(3), old = await w.show(1);
    ck(`★ ${how} ${where}을 열면 — 그 채팅의 값 · 그 채팅의 단추`, s.now.test(now) && s.old.test(old) && !s.never.test(now + old), J([now, old]));
    const told = await w.act(s.act); ck(`그 채팅의 단추도 바로 눌린다 (${how} · ${where})`, !told.length && s.done(w), J([told, w.vars(), w.session().current.meta.armed]));
    g.open(); await p; await sleep(20); const later = await w.show(3); ck(`답이 온 뒤에도 그 채팅의 값이다 (${how} · ${where})`, !s.never.test(later) && later.length > 20, later);
    w.go(0, 0); ck(`돌아오면 다시 제 값 (${how} · ${where})`, new RegExp(wait ? '체력 40' : '체력 45').test(await w.show(wait ? 3 : 1)), await w.show(wait ? 3 : 1));
  }
  { // 읽는 데 오래 걸리는 봇 — 그리기를 기다리는 상한(3초)을 넘겨도 앞 채팅의 값은 안 나온다
    const s = sides['다른 봇'], w = await boot({ schema: BOT, chars: s.chars, store: s.store(), llm: () => ok({ hp: -5 }) }); await w.send('하나', '첫 장면.');
    w.lag = 500; w.go(...s.at); const seen = await w.show(3); w.lag = 0; ck('★ 늦게 읽히는 채팅이라도 앞 채팅의 값은 안 그린다', !s.never.test(seen) && /비 둘/.test(seen), seen);
    await until(() => w.session()?.chatId === 'Z'); ck('읽히고 나면 제 값', s.now.test(await w.show(3)), await w.show(3));
  }
  { // 그림을 모듈로 받는 봇 — 켜자마자의 첫 스캔
    const w = await boot({ schema: bot((s) => { s.assets = { by: 'aux', moduleManifests: true, packs: [] }; }) }); ck('새로고침 직후에도 모듈의 그림 목록을 읽는다', !w.log.some((l) => /모듈 팩 스캔 오류/.test(l)), J(w.log.filter((l) => /모듈/.test(l))));
  }
};

T['⑦ 처리하다 끊긴 응답'] = async () => {
  const again = async (w, schema, more = {}) => boot({ schema, chars: [{ chats: C(w.chars[0].chats) }], store: w.store, ...more });
  {
    const aux = held(); let w = await boot({ schema: BOT, llm: () => ok({ hp: -5, gold: 40 }) }); await w.send('하나', '첫 장면.', { stream: true }); await w.settle();
    w.llm = aux; await w.send('둘', '금화를 주웠다.', { stream: true }); await aux.asked(); w = await again(w, BOT, { llm: () => ok({ hp: -5, gold: 40 }) }); await sleep(20);
    ck('★ 보조가 도는 사이 새로고침하면 — 못 옮긴 응답이라고 알린다', /반영되지 않았어요/.test(String(w.strip)) && /다시 반영/.test(String(w.strip)) && !/undefined|null/.test(w.strip), J(w.strip));
    ck('정기 계산은 돌아 있다', g3(w.vars()) === '45/140/2', g3(w.vars()));
    await w.press('sim-hitaux-again'); await until(() => w.vars().gold === 180); await sleep(20); ck('★ [다시 반영]으로 처음부터 답이 온 것과 같아진다', g3(w.vars()) === '40/180/2' && !/반영되지/.test(String(w.strip)), J([g3(w.vars()), w.strip]));
    w = await again(w, BOT); await sleep(20); ck('멀쩡한 채팅을 다시 열 때는 알림이 없다', !/반영되지/.test(String(w.strip)) && g3(w.vars()) === '40/180/2', J(w.strip));
  }
  {
    const aux = held(), S = bot((s) => { s.setup = { ai: { enabled: true, vars: ['hp', 'gold'] } }; }); let w = await boot({ schema: S, llm: aux }); await w.send('부자로 시작한다', '부자다.', { stream: true }); await aux.asked();
    w = await again(w, S, { llm: () => ({ type: 'success', result: J({ values: { gold: 5000 } }) }) }); await sleep(20); const told = /반영되지 않았어요/.test(String(w.strip)); await w.press('sim-hitaux-again'); await until(() => w.vars().gold === 5000, 1500);
    ck('최초설정 응답도 알리고 다시 받는다', told && w.vars().gold === 5000, J([told, g3(w.vars())]));
  }
  for (const stream of [true, false]) {
    const w = await boot({ schema: BOT, llm: () => ok({ hp: -5, gold: 40 }) }), g = gate(); await w.send('하나', '첫 장면.', { stream }); await w.settle();
    const p = w.send('둘', '둘째 장면이 길게 이어진다.', { stream, hold: stream ? null : g, gap: 12 }); await until(() => !!w.snap('send', 2)); if (stream) await sleep(18);
    await globalThis.__simcoreProfile.install(bot((s) => { s.vars[0].label = '생명'; }), '', null); g.open(); await p; await w.settle(); await sleep(20);
    ck(`★ 답이 오는 동안 [캐릭터에 적용]을 눌러도 그 응답이 안 사라진다 (${stream ? '스트리밍' : '비스트리밍'})`, g3(w.vars()) === '40/180/2' && /생명 40/.test(await w.show(3)), J([g3(w.vars()), await w.show(3)]));
  }
  { const aux = held(); let w = await boot({ schema: BOT, llm: aux }); const g = gate(); w.send('하나', '첫 장면.', { hold: g }); await until(() => !!w.snap('send', 0)); w = await again(w, BOT); await sleep(20); ck('답이 아직 안 온 채팅에는 알림이 없다', !/반영되지/.test(String(w.strip)), J(w.strip)); }
};

T['⑧ 답하지 않는 보조'] = async () => {
  for (const stream of [false, true]) {
    const S = stream ? '스트리밍' : '비스트리밍', aux = held(), w = await boot({ schema: BOT, llm: (n) => (n === 1 ? aux() : ok({ gold: 7 })), speed: 1000 });
    let done = false; const p = w.send('하나', '본문은 잘 왔다.', { stream }).then(() => { done = true; }); if (stream) await p;
    if (stream) { await aux.asked(); await Promise.race([w.send('둘', '둘째 장면.', { stream }).then(() => w.settle()), sleep(3000)]); ck(`★ 보조가 답하지 않아도 다음 말이 나간다 (${S})`, w.chat().message.length === 4 && w.vars().gold === 107, J([w.chat().message.length, g3(w.vars())])); }
    else { await until(() => done, 3000); await sleep(20); ck(`★ 보조가 답하지 않아도 본문은 들어온다 (${S})`, done && w.chat().message.length === 2, J(w.chat().message.length)); ck('그 응답은 못 받은 것으로 알린다', /반영되지 않았어요/.test(String(w.strip)) && /다시 반영/.test(String(w.strip)), J(w.strip)); }
    const before = J(w.snap('out', 1)); aux.give(ok({ gold: 999 })); await sleep(30); ck(`늦게 온 답은 버린다 (${S})`, J(w.snap('out', 1)) === before && w.vars().gold < 200, g3(w.vars()));
  }
};

T['⑨ 늦은 실패 표식'] = async () => {
  for (const arg of ['lua', 'aux']) {
    const w = await boot({ schema: BOT, arg, llm: () => fail('Plugin calls are blocked by the caller.'), speed: 100 }); await w.hooks.input('/액션 훈련'); await w.send('하나', '첫 장면.'); const a = C(w.snap('out', 1));
    const g = gate(), p = w.send('둘', '둘째 장면.', { hold: g }); await until(() => !!w.snap('send', 2)); await until(() => !!w.snap('out', 1).meta.auxMiss, 3000);
    const b = w.snap('out', 1); ck(`★ 답을 기다리는 사이 온 실패 표식은 표식만 얹는다 (${arg === 'lua' ? '루아 브리지' : '직접 호출 차단'})`, !!b.meta.auxMiss && J({ ...b, meta: { ...b.meta, auxMiss: 0 } }) === J({ ...a, meta: { ...a.meta, auxMiss: 0 } }), J([g3(a.vars), g3(b.vars), b.meta.pendingNotifies]));
    g.open(); await p; const one = block(w), v = g3(w.vars()); await w.reroll('둘째 다시.'); ck(`리롤해도 같은 소식 · 같은 값 (${arg})`, block(w) === one && /산사태/.test(one) && g3(w.vars()) === v, J([g3(w.vars()), v]));
  }
};

T['⑩ 스와이프'] = async () => {
  const llm = (_, m) => (/용이 불을/.test(m[0].content) ? ok({ hp: -40 }) : /금화를 주웠/.test(m[0].content) ? ok({ gold: 40 }) : ok({}));
  for (const stream of [false, true]) {
    const w = await boot({ schema: BOT, llm }), S = stream ? '스트리밍' : '비스트리밍'; await w.send('하나', '금화를 주웠다.', { stream }); await w.settle(); await w.reroll('용이 불을 뿜었다.', { stream }); await w.settle(); await w.show(1); await sleep(80);
    ck(`방금 받은 글에는 알림이 없다 (${S})`, !/다른 글로/.test(String(w.strip)), J(w.strip));
    w.swipe(0); await w.show(1); await until(() => /다른 글로/.test(String(w.strip)), 800); ck(`★ 앞 글로 넘기면 알린다 — [다시 반영]과 함께 (${S})`, /다른 글로 넘겼어요/.test(String(w.strip)) && /sim-hitaux-again/.test(String(w.strip)), J(w.strip));
    w.swipe(1); await w.show(1); await until(() => !/다른 글로/.test(String(w.strip)), 800); ck(`되돌아오면 알림이 걷힌다 (${S})`, !/다른 글로/.test(String(w.strip)), J(w.strip));
    w.swipe(0); await w.show(1); await until(() => /다른 글로/.test(String(w.strip)), 800); await w.press('sim-hitaux-again'); await until(() => w.vars().gold === 140, 1500); await sleep(80);
    ck(`★ 누르면 지금 보이는 글의 상태가 된다 (${S})`, g3(w.vars()) === '50/140/1', g3(w.vars())); await w.show(1); await sleep(80); ck(`그 글에는 더 안 알린다 (${S})`, !/다른 글로/.test(String(w.strip)), J(w.strip));
    w.swipe(1); await w.show(1); await until(() => /다른 글로/.test(String(w.strip)), 800); ck(`다시 뒤 글로 넘기면 또 알린다 (${S})`, /다른 글로/.test(String(w.strip)), J(w.strip));
    await w.send('둘', '걸었다.', { stream }); await w.settle(); ck(`다음 말을 보내면 걷힌다 (${S})`, !/다른 글로/.test(String(w.strip)), J(w.strip));
  }
  {
    const w = await boot({ schema: BOT, llm }); await w.send('하나', '금화를 주웠다.'); await w.reroll('용이 불을 뿜었다.'); const m = w.chat().message[1]; m.data = m.swipes[1] = m.data.replace('뿜었다', '뿜었다!!'); await w.show(1); await sleep(80);
    ck('★ 오타를 고친 것에는 안 뜬다', !/다른 글로/.test(String(w.strip)), J(w.strip)); delete m.swipeId; await w.show(1); await sleep(80); ck('번호가 없는 리수에서는 아무 일도 없다', !/다른 글로/.test(String(w.strip)), J(w.strip));
  }
  { // 확정 뒤에 넣은 그림이 넘겼다 돌아와도 남는다
    const S = bot((s) => { s.assets = { by: 'aux', packs: [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['rose'] }, { id: 'mood', values: ['default', 'smile'], fallback: 'default' }] }] }; });
    const w = await boot({ schema: S, chars: [{ assets: [['rose.default', 'x', 'webp'], ['rose.smile', 'y', 'webp']] }], llm: () => ok({}, { image: { who: 'rose', mood: 'smile' } }) }); await w.send('하나', '첫 응답.', { stream: true }); await w.settle(); await w.reroll('둘째 응답.', { stream: true }); await w.settle();
    const m = w.chat().message[1]; ck('★ 스트리밍 뒤에 넣은 그림이 넘겼다 돌아와도 남는다', m.data.startsWith('<img="rose.smile">') && m.swipes[m.swipeId] === m.data, J([m.data.slice(0, 24), m.swipes.at(-1).slice(0, 24)]));
  }
};

T['⑪ 시트 봇의 다시 반영'] = async () => {
  const S = bot((s) => { s.sheets = { every: 1, minGap: 0, notes: false }; s.time = { start: '2026-03-01 08:00', advance: 'explicit', expose: ['date', 'clock'] }; s.vars.push(int('skip_day', '넘긴 날', 0, 400), int('days', '정산', 0, 99)); s.actions.push({ id: 'night', label: '하루 마감', mode: 'oneshot', dayClose: true, effects: [{ set: 'days', expr: 'days + 1' }, { set: 'skip_day', expr: '1' }] }); s.rules.events.push({ id: 'rich', when: 'gold >= 150', once: true, notify: '부자', effects: [{ set: 'hp', expr: 'hp + 1' }] }); });
  const isSheet = (m) => /캐릭터 시트 관리자/.test(m[0].content), sheetAns = () => ok({}, { sheets: { 리비아: { 관계: '가까워졌다' } } });
  const run = async (first, sheet) => { let w1 = 0; const w = await boot({ schema: S, chars: [{ desc: '리비아는 기사다.\n⟦시트:리비아⟧' }], llm: (_, m) => (isSheet(m) ? sheet() : w1 === 0 ? ok({}) : first()) }); w.sys = '리비아는 기사다.\n⟦시트:리비아⟧'; await w.send('영', '아무 일도 없었다.'); await sleep(30); w1 = 1; await w.send('하나', '금화를 얻고 잠들었다.'); await sleep(40); return w; };
  const day = () => ok({ hp: -5, gold: 60 }, { day_passed: true }), gone = () => fail('The model `x` does not exist'), want = (await run(day, sheetAns)).snap('out', 3);
  for (const [name, sheet] of [['시트도 못 받았으면', gone], ['시트는 받았으면', sheetAns]]) {
    const w = await run(gone, sheet), miss = w.snap('out', 3); w.llm = (_, m) => (isSheet(m) ? sheetAns() : day()); await w.press('sim-hitaux-again'); await until(() => !w.snap('out', 3).meta.auxMiss && !w.snap('out', 3).meta.sheetDue, 2000); await sleep(30); const got = w.snap('out', 3);
    ck(`★ 시트 봇에서도 [다시 반영]은 처음부터 답이 온 것과 같다 (${name})`, !!miss.meta.auxMiss && J(got.vars) === J(want.vars) && J(got.meta.pendingNotifies) === J(want.meta.pendingNotifies), J([got.vars, want.vars]));
    ck(`시트 칸도 남는다 (${name})`, J(got.sheets.slots) === J(want.sheets.slots), J([got.sheets.slots, want.sheets.slots]));
  }
};

T['⑫ 다시 반영이 도는 동안'] = async () => {
  const start = async () => { const aux = held(), w = await boot({ schema: BOT, llm: () => fail('fetch failed') }); await w.send('하나', '첫 장면.'); w.llm = aux; await w.press('sim-hitaux-again'); await aux.asked(); return { w, aux }; };
  { const { w, aux } = await start(), told = await w.act('buy'); ck('★ 도는 동안 산 것은 막고 까닭을 알린다 — "샀어요" 해 놓고 되돌아가지 않는다', /진행 중/.test(told[0] || '') && w.vars().gold === 100, J([told, g3(w.vars())])); w.wait(121000); await sleep(200); ck('2분이 지나도 도는 동안은 막는다', (await w.act('buy')).length === 1, J(w.alerts));
    aux.give(ok({ gold: 40 })); await until(() => w.vars().gold === 140); await sleep(30); await w.act('buy'); ck('끝나면 바로 산다', w.vars().gold === 130 && w.snap('out', 1).vars.gold === 130, g3(w.vars())); }
  { const { w, aux } = await start(); w.llm = () => ok({ hp: -1 }); const g = gate(), p = w.send('/금화 +7\n둘', '둘째 장면.', { hold: g }); await until(() => !!w.snap('send', 2)); aux.give(ok({ gold: 40 })); await sleep(40);
    const told = await w.act('buy'); ck('★ 도는 사이 다음 말을 보내면 늦은 답은 버리고 보낸 것이 산다', w.snap('out', 1).vars.gold === 107 && w.snap('send', 2).vars.gold === 107, J([g3(w.snap('out', 1).vars), g3(w.snap('send', 2).vars)])); ck('버린 뒤에도 새 턴의 잠금은 그대로다', /진행 중/.test(told[0] || ''), J(told)); g.open(); await p; await sleep(20); ck('새 턴이 끝나면 풀린다', !(await w.act('buy')).length && g3(w.vars()) === '49/97/2', g3(w.vars())); }
  { const { w, aux } = await start(); w.llm = () => ok({}); const from = w.key(); w.branch(1); await w.show(1); const a = await w.act('buy'); aux.give(ok({ gold: 40 })); await sleep(40);
    ck('도는 사이 다른 채팅으로 옮기면 그 채팅은 안 막히고, 늦은 답도 안 들어온다', !a.length && w.vars().gold === 90 && w.session().chatId === w.chat().id && w.snap('out', 1, from).vars.gold === 100, J([a, g3(w.vars()), g3(w.snap('out', 1, from).vars)])); }
};

// 리스바드의 getChatFromIndex는 채팅을 베끼고, 최근 글이 달라졌으면 서버 조회까지 기다린다 — 스트리밍 조각마다 부르면 안 된다
T['⑬ 채팅을 통째로 읽는 횟수'] = async () => {
  const w = await boot({ schema: BOT, clock: true, screen: true, chars: [{ firstMessage: '눈이 내리는 아침이다. 이야기를 시작한다.' }], llm: () => ok({ gold: 40 }) });
  for (const t of ['하나', '둘', '셋']) { await w.run(w.send(t, t + '째 장면.', { stream: true, gap: 125 })); await w.pass(20000); }
  let n = 0; const first = gate(), p = w.send('넷', '넷째 장면이 아주 길게 이어진다. '.repeat(8), { stream: true, chunks: 40, gap: 125, hold: first }); await w.pass(3000); n = w.reads; first.open(); await w.run(p); const used = w.reads - n;
  ck('★ 조각 40개에 getChatFromIndex 한 번 — 이 턴의 글이라고 한 번 판정한 뒤로는 안 읽는다', used === 1, `${used}번`); await w.pass(20000); ck('결과는 그대로', g3(w.vars()) === '50/260/4' && /⟦simcore:7⟧$/.test(w.chat().message[7].data), J([g3(w.vars()), w.chat().message[7].data.slice(-16)]));
  n = w.reads; await w.pass(60000); ck('가만히 있으면 안 읽는다 — 1.5초 폴링은 자리만 본다', w.reads === n, `${w.reads - n}번`);
  n = w.reads; w.tap('sim-hitact-buy'); await w.pass(500); w.tap('sim-hitact-buy'); await w.pass(500); ck('단추를 눌러도 확인하느라 더 읽지는 않는다 (저장 때 한 번씩)', w.reads - n === 2 && w.vars().gold === 240, `${w.reads - n}번 ${g3(w.vars())}`);
  // 판정이 바뀔 수 있는 때 — 남이 돌린 출력 훅의 글이 끼어도 제 글로 안 친다
  const v = await boot({ schema: BOT, llm: () => ok({ gold: 40 }) }); let other = null; await v.send('하나', '첫 장면이 길게 이어진다.', { stream: true, chunks: 6, at: async (k) => { if (k === 6) { v.chat().isStreaming = false; other = await v.hooks.output('남의 플러그인이 돌린 글'); } } }); await v.settle();
  ck('스트리밍이 끝난 뒤 끼어든 남의 글에는 번호를 안 붙이고, 턴은 제 글로 센다', other === '남의 플러그인이 돌린 글' && g3(v.vars()) === '50/140/1' && /이어진다/.test(v.calls[0]), J([other, g3(v.vars())]));
};

T['⑭ 보낸 채팅을 놓치지 않는다'] = async () => {
  const A = 'sim:c0:A', B = 'sim:c0:B', two = (more = {}) => boot({ schema: BOT, chars: [{ chats: [{ id: 'A', message: [] }, BEE()] }], store: BEE_SAVE(), llm: () => ok({ hp: -5, gold: 40 }), ...more });
  for (const [name, re] of [['보내기', false], ['리롤', true]]) { // 장기기억 요약처럼 프롬프트를 짜는 데 오래 걸리는 사이
    const w = await two(); if (re) await w.send('하나', '첫 장면.'); const g = gate(), p = re ? w.reroll('화살이 스쳤다.', { build: g }) : w.send('하나', '화살이 스쳤다.', { build: g }); await sleep(20); w.go(0, 1); await w.show(3); g.open(); await p; await sleep(20);
    ck(`★ 프롬프트를 짜는 사이 다른 채팅으로 옮겨도 그 ${name}은 보낸 채팅의 턴이다`, g3(w.snap('out', 1, A)?.vars) === '45/140/1' && outs(w, B) === '1=90/900/1 3=80/800/2' && /체력 50 금화 100/.test(block(w)), J([outs(w, A), outs(w, B), block(w).slice(0, 40)]));
  }
  { // 맨 위 채팅의 마지막 응답에서 분기하자마자 리롤 — 자리 번호도 글도 그대로라 심코어는 분기를 모른다
    const w = await boot({ schema: BOT, llm: () => ok({ hp: -5, gold: 40 }) }); await w.send('하나', '첫 장면.'); await w.send('둘', '둘째 장면.'); const from = w.key(); w.branch(3); await w.reroll('둘째 장면 다시.');
    ck('★ 분기하자마자 리롤해도 앞 이야기를 물려받는다', w.session().chatId === w.chat().id && g3(w.vars()) === '40/180/2' && g3(w.snap('out', 3, from).vars) === '40/180/2', J([w.session().chatId, g3(w.vars())]));
  }
  { // 원본에는 답 없는 "간다"가, 분기에는 "간다 가자"가 — 분기를 리롤하고 원본으로
    const w = await boot({ schema: BOT, llm: () => ok({ hp: -5, gold: 40 }) }); await w.send('간다', '아주 길게 이어지는 첫 장면.'); await w.send('간다', 'x', { fail: true }); const a = w.key(), b = 'sim:c0:' + w.branch(1).id; await w.show(1); await w.send('간다 가자', '둘째 장면.');
    const g = gate(), p = w.reroll('둘째 장면 다시.', { build: g }); await sleep(20); w.go(0, 1); await w.show(1); await sleep(50); g.open(); await p; await w.settle();
    ck('분기한 채팅을 리롤하고 원본으로 옮겨도 그 리롤은 분기의 것이다', outs(w, a) === '1=45/140/1' && w.snap('out', 4, b)?.vars.ticks === 2 && w.snap('out', 4, b).vars.gold === 180, J([outs(w, a), outs(w, b)]));
  }
  for (const more of [false, true]) { // 저장해 두듯 분기만 떠 놓고 원본으로 돌아가 산다 — 분기는 자리도 글도 그대로라 그려진 것으로는 모른다
    const w = await boot({ schema: BOT, llm: () => ok({ gold: 40 }) }); await w.send('하나', '첫 장면.'); await w.show(1); w.branch(1); await w.show(1); if (more) w.newChat('N'); w.go(0, more ? 2 : 1); await w.show(1); await sleep(300); await w.act('buy'); const a = w.vars().gold;
    w.go(0, more ? 1 : 0); await w.show(1); await sleep(300); ck(`떠 놓은 분기는 원본에서 그 뒤에 산 것을 안 물려받는다${more ? ' (새 채팅까지 만들었어도)' : ''}`, a === 130 && w.session().chatId === w.chat().id && g3(w.vars()) === '50/140/1', J([a, w.session().chatId, w.chat().id, g3(w.vars())]));
  }
  { // 다시 보내고 프롬프트를 짜는 사이, 같은 말로 끝난 심코어를 안 쓰는 채팅으로
    const w = await boot({ schema: BOT, chars: [{}, { schema: null, chats: [{ id: 'P', message: [{ role: 'user', data: 'ㄱ' }, { role: 'char', data: '남의 봇의 긴 첫 답이다.' }, { role: 'user', data: '간다' }] }] }], llm: () => ok({ gold: 40 }) }); await w.send('하나', '첫 장면이 길게 이어진다.'); await w.send('간다', 'x', { fail: true });
    const g = gate(), p = w.generate('둘째 장면.', { build: g }); await sleep(20); w.go(1); await sleep(100); await until(() => !w.session(), 1000); g.open(); await p; await w.settle(); ck('같은 말로 끝난 남의 채팅으로 옮겨도 다시 보낸 말은 보낸 채팅의 턴이다', g3(w.snap('out', 3, A)?.vars) === '50/180/2', outs(w, A));
  }
  { // 심코어를 안 쓰는 봇에서 쓴 말이 떠나온 채팅의 답 없는 말과 같다
    const w = await boot({ schema: BOT, chars: [{}, { schema: null, chats: [{ id: 'P', message: [] }] }], llm: () => ok({ gold: 40 }) }); await w.send('간다', '첫 장면.'); w.chat().message.splice(1, 1); await w.show(0); await sleep(100); w.go(1); await sleep(100); await until(() => !w.session(), 1000);
    await w.send('간다', '남의 봇의 답.'); const one = w.calls.length; await w.reroll('남의 봇의 다른 답.'); await sleep(50); ck('심코어를 안 쓰는 봇의 글을 떠나온 채팅의 턴으로 치지 않는다', one === 1 && w.calls.length === 1 && !/simcore/.test(w.chat().message.at(-1).data), J([one, w.calls.length, w.chat().message.at(-1).data]));
  }
  { // 루아 브리지의 답이 다른 채팅을 보는 사이에 온다
    const w = await two({ arg: 'lua', speed: 100 }); await w.send('하나', '화살이 스쳤다.'); w.go(0, 1); await until(() => w.session()?.chatId === 'B'); Object.assign(w.chars[0].chats[0].scriptstate, { $simcore_aux_seq: '1', $simcore_aux_result: J({ changes: { hp: -5, gold: 40 } }) });
    await until(() => w.snap('out', 1, A)?.vars.gold === 140, 2500); ck('★ 루아 브리지의 답도 부른 채팅의 저장본에 적힌다', g3(w.snap('out', 1, A)?.vars) === '45/140/1' && outs(w, B) === '1=90/900/1 3=80/800/2' && w.chars[0].chats[0].scriptstate.$gold === '140', J([outs(w, A), outs(w, B)]));
  }
  { // 다른 캐릭터의 카드를 번호로 읽는 길이 없는 리수 — 그림만 빠지고 상태는 제대로. 깨진 그림 태그는 안 나간다
    const S = bot((s) => { s.assets = { by: 'aux', packs: [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['rose'] }, { id: 'mood', values: ['default', 'smile'], fallback: 'default' }] }] }; });
    for (const away of [true, false]) {
      const aux = held(), w = await boot({ schema: S, without: ['getCharacterFromIndex'], chars: [{ assets: [['rose.default', 'x', 'webp'], ['rose.smile', 'y', 'webp']] }, { schema: null, assets: [['kitten', 'z', 'webp']], chats: [{ id: 'P', message: [] }] }], llm: aux });
      const p = w.send('하나', '로즈가 웃었다.'); await aux.asked(); if (away) w.go(1); await sleep(200); aux.give(ok({ gold: 40 }, { image: { who: 'rose', mood: 'smile' } })); await p; const d = w.chars[0].chats[0].message[1].data;
      ck(`getCharacterFromIndex가 없는 리수 — ${away ? '다른 캐릭터를 보고 있으면 그림만 빠진다' : '그 채팅을 보고 있으면 그림도 그대로'}`, w.snap('out', 1, A).vars.gold === 140 && (away ? /^로즈가 웃었다/.test(d) : d.startsWith('<img="rose.smile">')), d);
    }
  }
  { // 답을 기다리는 사이 그 채팅을 지운다
    const w = await two(), g = gate(), p = w.send('하나', '화살이 스쳤다.', { hold: g }); await until(() => !!w.snap('send', 0, A)); w.chars[0].chats.splice(0, 1); w.go(0, 0); await w.show(3); await until(() => w.session()?.chatId === 'B', 2000); g.open(); await p; await sleep(30);
    ck('답을 기다리던 채팅을 지워도 남은 채팅은 멀쩡하다', outs(w, B) === '1=90/900/1 3=80/800/2' && w.vars().gold === 800 && !(await w.act('buy')).length && w.vars().gold === 790, J([outs(w, B), g3(w.vars())]));
  }
};

T['⑮ 명령으로 한 즉시 처리'] = async () => {
  const S = bot((s) => { s.messenger = { label: '톡', guide: 'x', rooms: [{ id: 'shop', label: '가게', notice: true }], notices: [{ id: 'receipt', room: 'shop', from: '가게', when: 'gold < 100', text: '영수증 — 남은 돈 {gold}' }] }; s.party = { label: '태블릿', nav: 'apps', tabs: [{ id: 'talk', label: '톡', panel: 'messenger' }] }; });
  const w = await boot({ schema: S }); const said0 = await w.hooks.input('/액션 사기\n가게를 나섰다.'), said = J(w.session().current.msgr?.rooms ?? null);
  ck('★ 그 자리에서 난 톡방 알림이 안 사라진다', w.vars().gold === 90 && said.includes('영수증 — 남은 돈 90'), J([w.vars().gold, said]));
  w.chat().message.push({ role: 'user', data: said0, chatId: 'u1' }); await w.generate('문이 닫혔다.'); await w.settle(); ck('알림은 한 통뿐', J(w.snap('out', 1).msgr.rooms).split('영수증').length === 2, J(w.snap('out', 1).msgr.rooms));
  ck('보조에게 이미 센 변화라고 알려 준다', w.calls.at(-1).includes('금화 100 → 90 (-10)'), '');
};

(async () => {
  const want = process.argv.slice(2);
  for (const [name, f] of Object.entries(T)) {
    if (want.length && !want.some((x) => name.includes(x))) continue;
    const a = performance.now(); try { await f(); } catch (e) { ck(`${name} — 끝까지 돈다`, false, e.stack); }
    if (process.env.V) console.log(name, ((performance.now() - a) / 1000).toFixed(1) + '초');
  }
  let bad = 0; for (const [good, n, x] of R) { if (!good) { bad++; console.log('FAIL', n, '→', String(x).slice(0, 1500)); } else if (process.env.V) console.log('PASS', n); }
  console.log(`[test-review12-flow] ${R.length - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
})();
