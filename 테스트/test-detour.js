const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.68.0 🚪 끼어들기 (actions[].detours) — 단추를 눌렀는데 다른 일이 먼저 온다. 계획: docs/plans/2026-12-27-데이트와-찾아오기.md
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC, E = SC.require('engine'), { validateSchema } = SC.require('validate'), Pa = SC.require('patch'), Ed = SC.require('editor');
const R = [], ck = (n, ok, x = '') => R.push([!!ok, n, x]), J = JSON.stringify, clone = (x) => JSON.parse(J(x));

const BOT = {
  simcore: '0.1', meta: { name: '끼어들기 시험' },
  vars: [{ id: 'who', label: '찾아올 사람', type: 'text', init: '' }, { id: 'here', label: '와 있는 사람', type: 'text', init: '' }, { id: 'milk', label: '우유', type: 'int', init: 0, min: 0, max: 99 }, { id: 'love', label: '마음', type: 'int', init: 0, min: 0, max: 100 },
    { id: 'skip_min', label: '분', type: 'int', init: 0, min: 0, max: 1440 }, { id: 'day', label: '요일 일', type: 'text', init: '' }],
  derived: [], time: { start: '2026-04-06 19:00', advance: 'explicit', expose: ['date', 'clock', 'hour', 'minute', 'weekday', 'elapsed'] },
  promptState: { template: '{date} {clock} 우유 {milk}' }, updater: { allow: [{ id: 'love' }] },
  actions: [{
    id: 'sleep', label: '🌙 하루 마감', mode: 'oneshot', dayClose: true, inject: '[하루 마감] 잠들었다.', effects: [{ set: 'milk', expr: 'milk + 6' }, { set: 'here', expr: '""' }, { set: 'who', expr: '"벨"' }, { set: 'skip_min', expr: '((7*60 - (hour*60 + minute)) + 1439) % 1440 + 1' }],
    detours: [
      { when: 'who == "없는 사람"', effects: [{ set: 'love', expr: '99' }], inject: '안 나온다' },
      { when: 'who != "" and hour >= 5', effects: [{ set: 'here', expr: 'who' }, { set: 'who', expr: '""' }, { set: 'love', expr: 'love + 3' }, { set: 'skip_min', expr: 'hour < 22 ? 22*60 - hour*60 - minute : 0' }], inject: '[한밤의 방문] {here}이 방문을 두드린다. 아직 하루가 안 끝났다.' },
    ],
  }],
};
const bot = (f) => { const s = clone(BOT); if (f) f(s); return s; };
const boot = (s = BOT, vars = {}) => { const t = E.initState(s); t.meta.setupDone = true; Object.assign(t.vars, vars); return E.reconcileState(s, t); };
const arm = (s, st, id = 'sleep') => E.toggleAction(s, clone(st), id).state;
const send = (s, st) => E.sendPhase(s, clone(st), { rng: () => 0.5 });
const out = (s, st, changes = {}, opts = {}) => E.outputPhase(s, clone(st), changes, {}, { rng: () => 0.5, ...opts });
const clock = (s, st) => E.makeLookup(s, st.vars)('clock'), date = (s, st) => E.makeLookup(s, st.vars)('date');

{
  const a = send(BOT, arm(BOT, boot(BOT, { who: '앤' })));
  ck('찾아올 사람이 있으면 — 잠 대신 그 일이 온다', a.state.vars.here === '앤' && a.state.vars.who === '' && a.state.vars.love === 3 && a.state.vars.milk === 0, J(a.state.vars));
  ck('글은 그때의 값으로 채워져 나간다', a.promptBlock.includes('[한밤의 방문] 앤이 방문을 두드린다') && !a.promptBlock.includes('[하루 마감]') && !a.promptBlock.includes('안 나온다'), a.promptBlock);
  ck('시계는 그 일의 시각까지만', clock(BOT, a.state) === '22:00' && date(BOT, a.state) === date(BOT, boot()), clock(BOT, a.state));
  ck('걸어 둔 것은 풀린다 — 하루를 닫은 것으로는 안 친다', !a.state.meta.armed.sleep && !a.state.meta.firedThisSend.sleep && !(a.consumedActions || []).includes('sleep') && a.state.meta.actionLastUsed.sleep === undefined, J(a.state.meta.firedThisSend));
  const b = out(BOT, a.state).state, c = send(BOT, arm(BOT, b));
  ck('다시 누르면 이제 잔다', c.state.vars.milk === 6 && c.state.vars.here === '' && clock(BOT, c.state) === '07:00' && date(BOT, c.state) !== date(BOT, b) && c.promptBlock.includes('[하루 마감]') && !c.promptBlock.includes('방문'), J([c.state.vars, clock(BOT, c.state)]));
  const d = send(BOT, arm(BOT, boot(BOT)));
  ck('올 사람이 없으면 보통대로 잔다', d.state.vars.milk === 6 && d.state.vars.who === '벨' && d.promptBlock.includes('[하루 마감]'), J(d.state.vars));
  ck('같은 자리에서 다시 굴려도 같다(리롤)', J(send(BOT, arm(BOT, boot(BOT, { who: '앤' })))) === J(a), '');
  const p = out(BOT, boot(BOT, { who: '앤' }), {}, { dayPassed: true });
  ck('서사가 넘긴 하루에는 안 끼어든다', p.dayClosed === true && p.state.vars.milk === 6 && p.state.vars.here === '', J(p.state.vars));
  const no = send(BOT, boot(BOT, { who: '앤' }));
  ck('안 눌렀으면 아무 일도 없다', no.state.vars.here === '' && no.state.vars.who === '앤', J(no.state.vars));
  const broken = bot((s) => { s.actions[0].detours[1].effects[2].expr = 'love / 0 + nothing('; });
  let ok = true; try { const x = send(broken, arm(broken, boot(broken, { who: '앤' }))); ok = !x.state.meta.armed.sleep; } catch (e) { ok = false; }
  ck('깨진 식이 있어도 멈추지 않는다', ok, '');
}
{   // ⏩ 빨리 가기
  const D = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'], K = '월화수목금토';
  const s = bot((x) => { x.vars.push(...D.map((d) => ({ id: 'job_' + d, label: d, type: 'enum', init: '우유', enum: ['우유', '휴식'] }))); x.schedule = { days: Object.fromEntries(D.map((d, i) => [K[i], 'job_' + d])), settleDay: '일', fastForward: { days: [...'월화수목금'] } }; });
  const v = validateSchema(s).errors, on = E.armFastForward(s, boot(s, { who: "앤" }), true), r = send(s, on.state);
  ck('⏩에는 안 끼어든다', !v.length && on.armed && r.state.meta.ffRan?.days > 0 && r.state.vars.here === '', J([v, on.blocked, r.state.meta.ffRan, r.state.vars]));
}
{
  const v = validateSchema(bot()); ck('본보기 — 오류 0', !v.errors.length, J(v.errors)); ck('본보기 — 모르는 칸이라는 경고도 없다', !v.warnings.some((w) => /detours/.test(w.path + w.msg)), J(v.warnings));
  const bad = (f, re, k = 'errors') => validateSchema(bot(f))[k].some((e) => re.test(e.msg));
  ck('검증 — 배열이 아님 · 조건 없음 · 할 일 없음', bad((s) => { s.actions[0].detours = {}; }, /배열/) && bad((s) => { delete s.actions[0].detours[1].when; }, /when/) && bad((s) => { s.actions[0].detours[1] = { when: 'milk > 0' }; }, /effects.*inject|할 일/), '');
  ck('검증 — 없는 변수(조건 · 효과 · 글)', bad((s) => { s.actions[0].detours[1].when = 'ghost > 1'; }, /ghost/) && bad((s) => { s.actions[0].detours[1].effects[0].set = 'ghost'; }, /ghost/) && bad((s) => { s.actions[0].detours[1].inject = '{ghost}'; }, /ghost/), '');
  ck('검증 — 조건에 rand는 못 쓴다', bad((s) => { s.actions[0].detours[1].when = 'rand(1,2) == 1'; }, /rand/), '');
  ck('검증 — 즉시 처리 · 지속형과는 같이 못 쓴다', bad((s) => { delete s.actions[0].dayClose; s.actions[0].instant = true; }, /끼어들기/) && bad((s) => { delete s.actions[0].dayClose; s.actions[0].mode = 'hold'; }, /끼어들기/), '');
  ck('경고 — 모르는 칸', bad((s) => { s.actions[0].detours[1].effect = []; }, /effect/, 'warnings'), '');
  const off = bot((s) => { delete s.actions[0].detours; }), a = send(off, arm(off, boot(off, { who: '앤' })));
  ck('안 적은 봇은 그대로', a.state.vars.milk === 6 && a.promptBlock.includes('[하루 마감]'), '');
}
{   // 이름 고치기 · 변수 쓰임 · 지우기
  const f = Ed.__test || Ed, idx = f.varReferenceIndex ? f.varReferenceIndex(BOT) : null;
  if (idx) { const l = (id) => (idx.get(id) || []).map((x) => x.where).join(); ck('편집기의 변수 쓰임에 잡힌다', /액션/.test(l('love')) && /액션/.test(l('here')), J([l('love'), l('here')])); }
  const p = { add: { actions: [clone(BOT.actions[0])], vars: [{ id: 'love', label: '마음', type: 'int', init: 0 }] } }; if (Pa.renameInPatch) { Pa.renameInPatch(p, 'vars', 'love', 'heart'); const d = p.add.actions[0].detours; ck('AI 패치에서 변수 이름을 바꾸면 여기도', d[1].effects[2].set === 'heart' && d[1].effects[2].expr === 'heart + 3', J(d)); }
}

const bad = R.filter((x) => !x[0]); for (const [ok, n, x] of R) console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : ` → ${String(x).slice(0, 700)}`}`);
console.log(`test-detour: ${R.length - bad.length} passed, ${bad.length} failed`); process.exit(bad.length ? 1 : 0);
