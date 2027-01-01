const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.30.0 📅 사람별 배정 (schedule.crew)
//
// 설계: docs/design-바이오로이드-세층-타이쿤.md §3.2 · 계획: docs/plans/2026-12-22-세층-2단계-바이오로이드.md 작업 1
// 요일마다 한 칸 대신, 사람마다 이번 주 담당(enum) + 쉬는 날 수(enum). 노출 이름 today_<id> · today_job(모두 이은 글).
// 편성표 칸은 같은 값을 두 자리에 못 둬서(한 인물 = 한 자리) 둘 다 우유를 맡길 수 없었다.
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC;
const engine = SC.require('engine');
const sch = SC.require('schedule');
const { validateSchema } = SC.require('validate');
const { seededRng } = SC.require('rng');

const R = [];
const ck = (n, fn) => { let r; try { r = fn(); } catch (e) { r = [false, '던짐: ' + e.message]; } R.push([!!r[0], n, r[1] ?? '']); };
const J = JSON.stringify, clone = (o) => JSON.parse(J(o));

const JOBS = ['우유', '꿀', '농장'], RESTS = ['0일', '1일', '2일', '3일'];
const en = (id, vals, init) => ({ id, label: id, type: 'enum', enum: vals, init });
const int = (id, init, max = 999) => ({ id, label: id, type: 'int', init, min: 0, max });
// 2026-05-18은 월요일
const BOT = {
  simcore: '0.1', meta: { name: 'crew-test' },
  time: { start: '2026-05-18 07:00', advance: 'explicit' },
  vars: [
    en('a_job', JOBS, '우유'), en('a_rest', RESTS, '2일'), en('b_job', JOBS, '꿀'), en('b_rest', RESTS, '1일'),
    { id: 'b_in', label: '카나타 있음', type: 'bool', init: true },
    int('milk', 0), int('honey', 0), int('fuel', 9), int('skip_min', 0, 1440), int('a_cond', 70, 100),
  ],
  actions: [{
    id: 'sleep', label: '🌙 잔다', mode: 'oneshot', dayClose: true,
    effects: [
      { set: 'milk', expr: 'milk + (today_a == "우유" ? 10 : 0) + (today_b == "우유" ? 10 : 0)' },
      { set: 'honey', expr: 'honey + (today_a == "꿀" ? 5 : 0) + (today_b == "꿀" ? 5 : 0)' },
      { set: 'fuel', expr: 'max(fuel - 1, 0)' },
      { set: 'skip_min', expr: '((1859 - hour * 60 - minute) % 1440) + 1' },
    ],
  }],
  schedule: {
    settleDay: '일', restWord: '휴식',
    crew: [
      { id: 'a', label: '아즈키', job: 'a_job', rest: 'a_rest', info: '컨디션 {a_cond}' },
      { id: 'b', label: '카나타', job: 'b_job', rest: 'b_rest', when: 'b_in' },
    ],
    restDays: { '0일': [], '1일': ['목'], '2일': ['수', '토'], '3일': ['화', '목', '토'] },
    fastForward: { days: ['월', '화', '수', '목', '금'], stopWhen: 'fuel < 1' },
  },
  updater: { allow: [{ id: 'skip_min', maxGain: 720 }] },
  promptState: { template: '{date} {clock} · {today_job} · 우유 {milk} · 꿀 {honey} · 연료 {fuel} · {a_cond}' },
};
const fresh = (s = BOT, vars = {}) => { const st = engine.initState(s); Object.assign(st.vars, vars); return st; };
const look = (s, st, k) => engine.makeLookup(s, st.vars)(k);
let n = 0;
const turn = (s, st, { arm = false, ff = false, changes = {}, dayPassed = false } = {}) => {
  let x = clone(st);
  if (arm) x = engine.toggleAction(s, x, 'sleep').state;
  if (ff) { const r = engine.armFastForward(s, x, true); if (r.blocked) throw new Error(r.blocked); x = r.state; }
  const send = engine.sendPhase(s, x, { rng: seededRng('crew', ++n, 's') });
  return { send, state: engine.outputPhase(s, send.state, changes, {}, { rng: seededRng('crew', n, 'o'), dayPassed }).state };
};
const nights = (s, st, k) => { for (let i = 0; i < k; i++) st = turn(s, st, { arm: true }).state; return st; };

ck('검증 오류 0 · 경고 0', () => { const v = validateSchema(BOT); return [!v.errors.length && !v.warnings.length, J([v.errors.slice(0, 3), v.warnings.slice(0, 3)])]; });
ck('월요일 — 둘 다 맡은 일', () => { const s = fresh(); const g = [look(BOT, s, 'today_a'), look(BOT, s, 'today_b'), look(BOT, s, 'today_job')]; return [J(g) === J(['우유', '꿀', '아즈키 우유 · 카나타 꿀']), J(g)]; });
ck('요일마다 — 쉬는 날 수대로 쉬고 정산날은 빈 글', () => {
  let s = fresh(); const a = [], b = [];
  for (let i = 0; i < 7; i++) { a.push(look(BOT, s, 'today_a')); b.push(look(BOT, s, 'today_b')); s = nights(BOT, s, 1); }
  return [J(a) === J(['우유', '우유', '휴식', '우유', '우유', '휴식', '']) && J(b) === J(['꿀', '꿀', '꿀', '휴식', '꿀', '꿀', '']), J([a, b])];
});
ck('정산날 today_job은 빈 글', () => { const s = nights(BOT, fresh(), 6); return [look(BOT, s, 'weekday') === '일' && look(BOT, s, 'today_job') === '', J([look(BOT, s, 'weekday'), look(BOT, s, 'today_job')])]; });
ck('합류 전(when 거짓) — 일이 비고 이은 글에도 안 나온다', () => { const s = fresh(BOT, { b_in: false }); const g = [look(BOT, s, 'today_b'), look(BOT, s, 'today_job')]; return [J(g) === J(['', '아즈키 우유']), J(g)]; });
ck('둘이 같은 일 — 둘 다 정산된다', () => { const s = nights(BOT, fresh(BOT, { b_job: '우유' }), 1); return [s.vars.milk === 20, s.vars.milk]; });
ck('⏩ 한 번 = 🌙 여섯 번', () => {
  const f = turn(BOT, fresh(), { ff: true }), w = nights(BOT, fresh(), 6), g = (s) => [s.vars.milk, s.vars.honey, s.vars.fuel, look(BOT, s, 'weekday')];
  return [J(g(f.state)) === J(g(w)) && J(g(w)) === J([40, 25, 3, '일']) && f.state.meta.ffRan.stop === 'settle', J([g(f.state), g(w), f.state.meta.ffRan])];
});
ck('⏩ 날 줄에 사람마다 한 일', () => { const p = String(turn(BOT, fresh(), { ff: true }).send.promptBlock); return [p.includes('[월] 아즈키 우유 · 카나타 꿀 —') && p.includes('[수] 아즈키 휴식 · 카나타 꿀 —'), p.split('\n').filter((l) => /^\[[월수]\]/.test(l)).join(' / ')]; });
ck('보조의 분은 자정에서 멈춘다 (일정 봇 규칙 그대로)', () => { let s = fresh(); for (const m of [720, 290, 60]) s = turn(BOT, s, { changes: { skip_min: m } }).state; return [look(BOT, s, 'weekday') + look(BOT, s, 'clock') === '월23:59', look(BOT, s, 'weekday') + look(BOT, s, 'clock')]; });

const cfg = sch.scheduleConfig(BOT), byId = Object.fromEntries(BOT.vars.map((v) => [v.id, v]));
ck('고르기 — 담당 · 쉬는 날, 없는 값과 없는 사람은 거절', () => {
  const v = fresh().vars, p = (id, k, x) => sch.applyCrewPick(cfg, byId, v, id, k, x);
  return [J(p('a', 'job', '꿀').changes) === J({ a_job: '꿀' }) && J(p('b', 'rest', '3일').changes) === J({ b_rest: '3일' })
    && !!p('a', 'job', '낮잠').error && !!p('z', 'job', '꿀').error && !!p('a', 'cond', '꿀').error, J([p('a', 'job', '꿀'), p('a', 'job', '낮잠'), p('z', 'job', '꿀')])];
});
ck('같은 일을 둘에게 골라도 남의 칸을 안 건드린다', () => { const r = sch.applyCrewPick(cfg, byId, { a_job: '우유', b_job: '꿀' }, 'b', 'job', '우유'); return [J(r) === J({ changes: { b_job: '우유' } }), J(r)]; });
ck('패널 재료 — 있는 사람만, 담당·쉬는 날·쉬는 요일·상태 글', () => {
  const m = engine.crewPanel(BOT, fresh(BOT, { b_in: false })), a = m[0];
  return [m.length === 1 && a.label === '아즈키' && a.job.value === '우유' && a.job.options.length === 3 && a.rest.value === '2일' && J(a.off) === J(['수', '토']) && a.today === '우유' && a.info === '컨디션 70', J(m)];
});

// ── 요일마다 바꾼 일 (crew[].week v1.78.0) ── 안 적은 날은 담당과 쉬는 날 그대로
const WEEK = clone(BOT);
WEEK.vars.push({ id: 'a_week', label: '아즈키 요일별', type: 'list', init: [], maxItems: 6 }, { id: 'menu', label: '식단', type: 'text', init: '꿀떡' });
WEEK.schedule.crew[0].week = 'a_week'; WEEK.schedule.dayInfo = { 월: '{menu}', 금: '{fuel > 5 ? "꿀 +2" : ""}' };
const wcfg = sch.scheduleConfig(WEEK), wby = Object.fromEntries(WEEK.vars.map((v) => [v.id, v])), plan = (...a) => fresh(WEEK, { a_week: a });
const pickDay = (week, day, value) => sch.applyCrewPick(wcfg, wby, { ...fresh(WEEK).vars, a_week: week }, 'a', 'day', value, day, ['일', '월', '화', '수', '목', '금', '토']);
ck('요일별 — 검증 오류 0 · 경고 0', () => { const v = validateSchema(WEEK); return [!v.errors.length && !v.warnings.length, J([v.errors.slice(0, 3), v.warnings.slice(0, 3)])]; });
ck('요일별 — 적은 날만 그 일, 쉬는 요일에도 일하고 일하는 요일에도 쉰다. 정산날은 그대로', () => {
  let s = plan('수:꿀', '금:휴식', '일:우유'); const a = [], b = [];
  for (let i = 0; i < 7; i++) { a.push(look(WEEK, s, 'today_a')); b.push(look(WEEK, s, 'today_b')); s = nights(WEEK, s, 1); }
  return [J(a) === J(['우유', '우유', '꿀', '우유', '휴식', '휴식', '']) && J(b) === J(['꿀', '꿀', '꿀', '휴식', '꿀', '꿀', '']), J([a, b])];
});
ck('요일별 — 다음 주에도 그대로', () => { const s = nights(WEEK, plan('월:농장'), 7); return [look(WEEK, s, 'weekday') === '월' && look(WEEK, s, 'today_a') === '농장', look(WEEK, s, 'today_a')]; });
ck('★ 요일별 — ⏩ 한 번 = 🌙 여섯 번, 날 줄에도 그날의 일', () => {
  const s = plan('화:꿀', '수:꿀', '토:우유'), f = turn(WEEK, s, { ff: true }), w = nights(WEEK, s, 6), g = (x) => [x.vars.milk, x.vars.honey, look(WEEK, x, 'weekday')];
  return [J(g(f.state)) === J(g(w)) && J(g(w)) === J([40, 35, '일']) && f.send.promptBlock.includes('[화] 아즈키 꿀'), J([g(f.state), g(w)])];
});
ck('요일별 — 없어진 일 · 모르는 요일은 못 본 척', () => { const s = plan('월:낮잠', '달:꿀', '깨진글'); return [look(WEEK, s, 'today_a') === '우유', look(WEEK, s, 'today_a')]; });
ck('요일별 — 명절(off)에는 다 같이 쉰다', () => { const q = clone(WEEK); q.schedule.off = 'fuel == 9'; return [look(q, plan('월:꿀'), 'today_a') === '휴식', look(q, plan('월:꿀'), 'today_a')]; });
ck('요일별 — jobs_1 … : 그날 만드는 것들 (정산날 다음 날이 1, 쉬는 사람과 없는 사람은 뺀다)', () => {
  const g = (vars) => { const s = fresh(WEEK, vars); return [1, 3, 4].map((k) => look(WEEK, s, `jobs_${k}`)); };
  const a = g({ a_week: ['월:농장'] }), b = g({ b_in: false });
  return [J(a) === J([['농장', '꿀'], ['꿀'], ['우유']]) && J(b) === J([['우유'], [], ['우유']]) && look(WEEK, fresh(WEEK), 'jobs_7') === undefined && look(BOT, fresh(), 'jobs_1') !== undefined, J([a, b])];
});
ck('요일별 고르기 — 한 날만 바뀌고, 비우면 담당대로, 전부 지우기', () => {
  const a = pickDay(['월:꿀', '수:농장'], '수', '우유'), b = pickDay(['월:꿀', '수:농장'], '수', null), c = sch.applyCrewPick(wcfg, wby, { a_week: ['월:꿀'] }, 'a', 'clear'), d = pickDay([], '금', '휴식');
  return [J(a.changes) === J({ a_week: ['월:꿀', '수:우유'] }) && J(b.changes) === J({ a_week: ['월:꿀'] }) && J(c.changes) === J({ a_week: [] }) && J(d.changes) === J({ a_week: ['금:휴식'] }), J([a, b, c, d])];
});
ck('요일별 고르기 — 없는 일 · 정산날 · 칸이 없는 사람은 거절', () => [!!pickDay([], '월', '낮잠').error && !!pickDay([], '일', '꿀').error && !!pickDay([], '달', '꿀').error && !!sch.applyCrewPick(wcfg, wby, {}, 'b', 'day', '꿀', '월').error, '']);
ck('요일별 패널 재료 — 요일마다 하는 일 · 바꿨나 · 지났나, 요일 글은 지금 값으로', () => {
  const s = nights(WEEK, plan('수:꿀'), 2), m = engine.crewPanel(WEEK, s), d = engine.weekPanel(WEEK, s);
  return [J(m[0].week.map((x) => [x.day, x.job, x.set, x.past, x.today])) === J([['월', '우유', false, true, false], ['화', '우유', false, true, false], ['수', '꿀', true, false, true], ['목', '우유', false, false, false], ['금', '우유', false, false, false], ['토', '휴식', false, false, false]])
    && m[1].week === null && J(d) === J([{ day: '월', text: '꿀떡', past: true, today: false }, { day: '화', text: '', past: true, today: false }, { day: '수', text: '', past: false, today: true }, { day: '목', text: '', past: false, today: false }, { day: '금', text: '꿀 +2', past: false, today: false }, { day: '토', text: '', past: false, today: false }]) && engine.weekPanel(BOT, fresh()).length === 0, J([m[0].week, d])];
});
for (const [name, f, word] of [['목록이 아닌 변수', (s) => { s.schedule.crew[0].week = 'a_job'; }, 'list'], ['없는 변수', (s) => { s.schedule.crew[0].week = 'zz'; }, 'zz'], ['요일 수보다 좁은 목록', (s) => { s.vars.find((v) => v.id === 'a_week').maxItems = 3; }, 'maxItems'], ['요일이 아닌 글', (s) => { s.schedule.dayInfo.달 = 'x'; }, '달'], ['요일 글의 오타', (s) => { s.schedule.dayInfo.월 = '{menuu}'; }, 'menuu']]) {
  ck('요일별 검증 — ' + name, () => { const s = clone(WEEK); f(s); const v = validateSchema(s); return [[...v.errors, ...v.warnings].some((e) => J(e).includes(word)), J(v.errors.slice(0, 2))]; });
}
ck('요일별 — 진단이 "바꾸는 곳 없음"으로 안 잡는다', () => { const t = J(SC.require('diagnose').diagnose(WEEK)); return [!/고정[^"]*a_week|a_week[^"]*(바꾸는 곳|고정)/.test(t), '']; });
ck('단추가 막힌 까닭 — 까닭 변수만 보는 조건이면 그 글을', () => {
  const s = clone(BOT); s.vars.push({ id: 'why', label: '못 가는 까닭', type: 'text', init: '다 같이 쉬는 날이다' }, { id: 'who', label: '누구', type: 'text', init: '마린' });
  const r = (w, vars) => engine.lockReason(s, fresh(s, vars), w);
  return [r('why == ""') === '다 같이 쉬는 날이다' && r("why == ''") === '다 같이 쉬는 날이다' && r('why == ""', { why: '' }) === null && r('why == "" and fuel > 99') === null && r('fuel > 99') === null && r(undefined) === null, J(r('why == ""'))];
});

// 장부용 변수 (vars[].quiet v1.30.0) — 값은 그대로 바뀌고 보이는 자리에서만 빠진다
{
  const q = clone(BOT); q.vars.find((v) => v.id === 'milk').quiet = true;
  const night = (s) => { const x = engine.toggleAction(s, fresh(s), 'sleep').state; return engine.sendPhase(s, x, { rng: seededRng('crew', 'q', 's') }); };
  const html = (s, r) => String(SC.require('render').renderStatusHtml(s, r.state, r.changeLog)).replace(/<style[\s\S]*?<\/style>/g, '');
  ck('장부용(quiet) — 변화 카드 · 이번 턴 변화 · 보조 원장에서 빠지고 값은 바뀐다', () => {
    const a = night(BOT), b = night(q), seen = (s, r) => [/milk <span|<b>milk<\/b>/.test(html(s, r)), J(r.state.meta.lastChanges).includes('milk')];
    return [a.state.vars.milk === 10 && b.state.vars.milk === 10 && J(seen(BOT, a)) === '[true,true]' && J(seen(q, b)) === '[false,false]' && html(q, b).includes('honey') && !html(q, b).includes('milk'), J([seen(BOT, a), seen(q, b)])];
  });
  ck('장부용(quiet) — ⏩ 날 줄 · 원장 · 시스템 관리 항목에서도 빠진다', () => {
    const a = turn(BOT, fresh(), { ff: true }).send, b = turn(q, fresh(q), { ff: true }).send, day = (r) => String(r.promptBlock).split('\n').filter((l) => l.startsWith('[월]')).join('');
    const aux = (s) => (String(engine.buildAuxPrompt(s, fresh(s), '글', '', '')).split('\n').find((l) => l.includes('시스템 관리 항목')) || '');
    return [day(a).includes('milk') && !day(b).includes('milk') && !J(b.state.meta.lastChanges).includes('milk') && aux(BOT).includes('milk') && aux(q).includes('honey') && !aux(q).includes('milk') && b.state.vars.milk === 40, J([day(b), aux(q).slice(0, 80)])];
  });
  ck('장부용(quiet)에 조건식 — 참인 동안만 숨는다', () => {
    const c = clone(BOT); c.vars.find((v) => v.id === 'milk').quiet = 'not b_in';
    const aux = (vars) => (String(engine.buildAuxPrompt(c, fresh(c, vars), '글', '', '')).split('\n').find((l) => l.includes('시스템 관리 항목')) || '');
    const card = (vars) => { const r = engine.sendPhase(c, engine.toggleAction(c, fresh(c, vars), 'sleep').state, { rng: seededRng('crew', 'q', 's') }); return html(c, r).includes('milk') + '/' + J(r.state.meta.lastChanges).includes('milk'); };
    const g = [aux({ b_in: false }).includes('milk'), aux({ b_in: true }).includes('milk'), card({ b_in: false }), card({ b_in: true })], w = clone(c); w.vars.find((v) => v.id === 'milk').quiet = 'not b_inn';
    return [J(g) === J([false, true, 'false/false', 'true/true']) && !validateSchema(c).errors.length && validateSchema(w).errors.some((e) => J(e).includes('b_inn')), J([g, validateSchema(c).errors])];
  });
  ck('장부용(quiet) — 검증이 아는 키, bool이 아니면 오류', () => { const w = clone(q), v = validateSchema(q); w.vars.find((x) => x.id === 'milk').quiet = 3; return [!v.errors.length && !v.warnings.length && validateSchema(w).errors.some((e) => J(e).includes('quiet')), J(validateSchema(w).errors)]; });
}

// 검증
const errs = (f) => { const s = clone(BOT); f(s); return validateSchema(s); };
const hasErr = (name, f, word) => ck('검증 오류 — ' + name, () => { const v = errs(f); return [v.errors.some((e) => J(e).includes(word)), J(v.errors.slice(0, 2))]; });
hasErr('요일 칸(days)과 같이 씀', (s) => { s.schedule.days = { 월: 'a_job' }; }, '하나만');
hasErr('없는 변수', (s) => { s.schedule.crew[0].job = 'nope'; }, 'nope');
hasErr('enum이 아닌 담당', (s) => { s.schedule.crew[0].job = 'milk'; }, 'enum');
hasErr('쉬는 날 값에 요일이 안 정해짐', (s) => { delete s.schedule.restDays['2일']; }, '2일');
hasErr('요일이 아닌 쉬는 날', (s) => { s.schedule.restDays['1일'] = ['목요일']; }, '목요일');
hasErr('정산날에 쉼', (s) => { s.schedule.restDays['1일'] = ['일']; }, '정산날');
hasErr('id 겹침', (s) => { s.schedule.crew[1].id = 'a'; }, '겹');
hasErr('두 사람이 같은 변수', (s) => { s.schedule.crew[1].job = 'a_job'; }, 'a_job');
hasErr('빈 crew', (s) => { s.schedule.crew = []; }, 'crew');
hasErr('when 식의 오타', (s) => { s.schedule.crew[1].when = 'b_inn'; }, 'b_inn');
ck('경고 — today_a라는 변수가 이미 있다', () => { const v = errs((s) => { s.vars.push(int('today_a', 0)); }); return [v.warnings.some((w) => J(w).includes('today_a')), J(v.warnings.slice(0, 2))]; });
ck('경고 — 담당 값에 쉬는 말과 같은 이름', () => { const v = errs((s) => { s.vars[0].enum.push('휴식'); }); return [v.warnings.some((w) => J(w).includes('휴식')), J(v.warnings.slice(0, 2))]; });
ck('요일 칸 봇엔 today_<id>가 없다', () => {
  const s = clone(BOT); s.schedule = { days: { 월: 'a_job' }, settleDay: '일' }; s.actions[0].effects.splice(0, 2);
  return [look(s, fresh(s), 'today_a') === undefined && look(s, fresh(s), 'today_job') === '우유' && !validateSchema(s).errors.length, J(validateSchema(s).errors)];
});
ck('진단 — 배정 변수를 "바꾸는 곳 없음"으로 안 잡는다', () => {
  const t = J(SC.require('diagnose').diagnose(BOT));
  const bad = ['a_job', 'a_rest', 'b_job', 'b_rest'].filter((id) => new RegExp(`고정[^"]*${id}|${id}[^"]*(바꾸는 곳|고정)`).test(t));
  return [!bad.length, bad.join(', ') || '없음'];
});

// 패널을 실제로 돌려 본다 — 번들에서 일정 패널 구간을 떼어 가짜 DOM으로 (test-schedule ⑥과 같은 결)
const mkEl = (tag) => {
  const el = { tagName: String(tag).toUpperCase(), children: [], className: '', disabled: false, title: '', _text: '',
    classList: { add(...c) { el.className = (el.className + ' ' + c.join(' ')).trim(); } },
    appendChild(c) { el.children.push(c); return c; }, append(...cs) { for (const c of cs) el.appendChild(c); }, addEventListener() {}, click() { return el.onclick?.(); } };
  Object.defineProperty(el, 'textContent', { get() { return el._text + el.children.map((c) => c.textContent).join(''); }, set(v) { el._text = String(v); el.children = []; } });
  Object.defineProperty(el, 'innerHTML', { get: () => '', set() { el.children = []; el._text = ''; } });
  return el;
};
const all = (root, pred, out = []) => { for (const c of root.children) { if (pred(c)) out.push(c); all(c, pred, out); } return out; };
const mount = (schema, st) => {
  const session = { current: st }, commits = [];
  const seg = src.slice(src.indexOf('  function scheduleWeekdays()'), src.indexOf('  async function onFastForwardClick('));
  const api = new Function('document', 'schema', 'session', 'engine', 'scheduleMod', 'timeMod', 'commits', `
    let gameNotice = null, scheduleView = { confirm: false, day: null }, turnBusy = false; const root = document.createElement('div'), TURN_BUSY_MSG = '바쁨';
    const renderGamePanel = () => renderSchedulePanel(root), closeGamePanel = () => {}, onFastForwardClick = () => {};
    const commitPanelChanges = async (c) => { Object.assign(session.current.vars, c); commits.push(c); renderGamePanel(); };
    ${seg}
    renderGamePanel(); return { root, notice: () => gameNotice };`)({ createElement: mkEl }, schema, session, engine, sch, SC.require('time'), commits);
  return { ...api, session, commits };
};
const panelTests = async () => {
  const w = mount(BOT, fresh());
  const crew = all(w.root, (e) => e.className === 'scs-crew');
  ck('패널 — 사람 둘, 요일 줄은 없다', () => [crew.length === 2 && crew[0].textContent.startsWith('아즈키오늘 우유 · 컨디션 70') && !w.root.textContent.includes('정산날\n') && !w.root.textContent.includes('월 · 오늘'), w.root.textContent]);
  await all(crew[1], (e) => e.tagName === 'BUTTON' && e.textContent === '우유')[0].click();
  await all(all(w.root, (e) => e.className === 'scs-crew')[0], (e) => e.tagName === 'BUTTON' && e.textContent === '3일')[0].click();
  ck('패널 — 카나타도 우유로, 아즈키 쉬는 날 3일로 (서로 안 건드림)', () => {
    const v = w.session.current.vars; return [v.a_job === '우유' && v.b_job === '우유' && v.a_rest === '3일' && v.b_rest === '1일' && w.commits.length === 2 && w.notice() === '✓ 아즈키 — 쉬는 날 3일', J([w.commits, w.notice()])];
  });
  // 요일별 (v1.78.0) — 칸을 누르면 그날 고를 것이 펼쳐진다
  const z = mount(WEEK, nights(WEEK, fresh(WEEK), 1)), card = () => all(z.root, (e) => e.className === 'scs-crew')[0], btn = (txt) => all(card(), (e) => e.tagName === 'BUTTON' && e.textContent === txt)[0], days = () => all(card(), (e) => /scs-dc/.test(e.className)).map((e) => e.textContent + (/scg-on/.test(e.className) ? '*' : ''));
  ck('패널 요일별 — 맨 위에 요일 글, 사람마다 여섯 칸', () => [J(all(z.root, (e) => /scs-wd( |$)/.test(e.className)).map((e) => e.textContent)) === J(['월꿀떡', '화', '수', '목', '금꿀 +2', '토']) && J(days()) === J(['월우유', '화우유', '수휴식', '목우유', '금우유', '토휴식']) && !btn('담당대로'), J(days())]);
  await btn('금우유').click();
  ck('패널 요일별 — 누르면 그날 고를 것과 요일 글', () => { const o = all(card(), (e) => /scs-open-row/.test(e.className))[0]; return [!!o && o.textContent.startsWith('금요일') && o.textContent.includes('꿀 +2') && J(all(o, (e) => e.tagName === 'BUTTON').map((e) => e.textContent)) === J(['담당대로', '우유', '꿀', '농장', '휴식']), o?.textContent]; });
  await all(all(card(), (e) => /scs-open-row/.test(e.className))[0], (e) => e.tagName === 'BUTTON' && e.textContent === '꿀')[0].click();
  ck('패널 요일별 — 고르면 그날만 바뀌고 펼친 채로 남는다', () => [J(z.session.current.vars.a_week) === J(['금:꿀']) && z.session.current.vars.a_job === '우유' && days()[4] === '금꿀*' && z.notice() === '✓ 아즈키 — 금요일 꿀' && !!btn('담당대로'), J([days(), z.notice()])]);
  await btn('↺ 모두 담당대로').click();
  ck('패널 요일별 — 모두 담당대로', () => [J(z.session.current.vars.a_week) === '[]' && !days().some((x) => x.endsWith('*')) && !btn('↺ 모두 담당대로'), J(days())]);
  const none = mount(BOT, fresh(BOT, { b_in: false }));
  ck('패널 — 합류 전인 사람은 줄이 없다', () => [all(none.root, (e) => e.className === 'scs-crew').length === 1 && !none.root.textContent.includes('카나타'), none.root.textContent]);
};

panelTests().catch((e) => ck('패널 시험이 던졌다', () => [false, e.stack])).then(() => {
let f = 0;
for (const [c, name, x] of R) { if (!c) { f++; console.log(`FAIL ${name} → ${x}`); } }
console.log(`${R.length - f} passed, ${f} failed`);
process.exit(f ? 1 : 0);
});
